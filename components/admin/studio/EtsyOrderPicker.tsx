"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import styles from "@/components/shop/customizer/styles";
import type { EtsyOrder } from "@/lib/etsy/orders";

type OrdersResponse = {
  configured: boolean;
  connected: boolean;
  orders: EtsyOrder[];
  error?: string;
};

function orderLabel(order: EtsyOrder) {
  const date = order.createdAt ? new Date(order.createdAt).toLocaleDateString() : "";
  const item = order.items[0];
  const itemText = item
    ? `${item.quantity} × ${item.title.slice(0, 40)}${order.items.length > 1 ? ` +${order.items.length - 1}` : ""}`
    : "";
  return [`#${order.receiptId}`, order.shipping.name, itemText, date]
    .filter(Boolean)
    .join(" · ");
}

export default function EtsyOrderPicker({ onPick }: { onPick: (order: EtsyOrder) => void }) {
  const [state, setState] = useState<OrdersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [selectedId, setSelectedId] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch("/api/admin/etsy/orders", { cache: "no-store", signal: controller.signal });
        const json = (await res.json().catch(() => null)) as OrdersResponse | null;
        if (!controller.signal.aborted) setState(
          json ?? { configured: true, connected: true, orders: [], error: `Request failed (${res.status})` }
        );
      } catch {
        if (!controller.signal.aborted)
          setState({ configured: true, connected: true, orders: [], error: "Could not load Etsy orders" });
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [revision]);

  const selected = state?.orders.find((order) => order.receiptId === selectedId) ?? null;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-sub text-xs font-bold uppercase tracking-widest text-white">
          Import from Etsy
        </h2>
        {state?.connected && (
          <button
            type="button"
            onClick={() => { setLoading(true); setRevision(value => value + 1); }}
            disabled={loading}
            className="flex items-center gap-1.5 font-sub text-[11px] font-bold uppercase tracking-widest text-muted hover:text-white disabled:opacity-40"
          >
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        )}
      </div>

      {!state && <p className={styles.hint}>Loading Etsy orders…</p>}

      {state && !state.configured && (
        <p className={styles.hint}>
          Etsy isn&apos;t set up yet. Add ETSY_API_KEY and ETSY_SHARED_SECRET to the environment, then
          connect the shop here.
        </p>
      )}

      {state?.configured && !state.connected && (
        <div className="space-y-2">
          <p className={styles.hint}>
            {state.error ?? "Connect the Etsy shop to import open orders."}
          </p>
          <a
            href="/api/admin/etsy/connect"
            className="inline-flex h-10 items-center border border-border bg-carbon px-4 font-sub text-xs font-bold uppercase tracking-widest text-white hover:border-white/30"
          >
            Connect Etsy
          </a>
        </div>
      )}

      {state?.connected && (
        <>
          {state.error && <p className="font-body text-xs text-redline">{state.error}</p>}
          {!state.error && state.orders.length === 0 && (
            <p className={styles.hint}>No open Etsy orders waiting outside Printify.</p>
          )}
          {state.orders.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <label className={styles.label} htmlFor="studio-etsy-import">
                Open Etsy orders not in Printify ({state.orders.length})
              </label>
              <select
                id="studio-etsy-import"
                className={styles.input}
                value={selectedId}
                onChange={(e) => {
                  setSelectedId(e.target.value);
                  const order = state.orders.find((o) => o.receiptId === e.target.value);
                  if (order) onPick(order);
                }}
              >
                <option value="">Choose an order to fill the form…</option>
                {state.orders.map((order) => (
                  <option key={order.receiptId} value={order.receiptId}>
                    {order.studioOrderId ? "⚠ " : ""}
                    {orderLabel(order)}
                  </option>
                ))}
              </select>
            </div>
          )}
          {selected?.studioOrderId && (
            <p className="border border-amber-500/40 bg-amber-500/10 p-3 font-body text-xs text-amber-200">
              A Studio order already exists for Etsy #{selected.receiptId} (order{" "}
              {selected.studioOrderId.slice(0, 8)}). Creating another one will print it twice.
            </p>
          )}
        </>
      )}
    </section>
  );
}
