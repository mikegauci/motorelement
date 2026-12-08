"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { saveVariantsAction } from "@/app/(admin)/admin/products/actions";
import type { ProductVariant } from "@/types/product";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { buttonClass, inputClass } from "@/components/admin/ui/classes";
import { centsToInput, formatCents, inputToCents } from "./format";

interface Draft {
  price: string;
  enabled: boolean;
}

function marginTone(margin: number | null) {
  if (margin === null) return "text-muted";
  if (margin <= 0) return "text-redline";
  if (margin < 500) return "text-yellow-400";
  return "text-green-400";
}

export function VariantsEditor({
  productId,
  variants,
}: {
  productId: string;
  variants: ProductVariant[];
}) {
  const router = useRouter();
  const initial = useMemo(
    () =>
      Object.fromEntries(
        variants.map((variant) => [
          variant.id,
          { price: centsToInput(variant.price), enabled: variant.enabled },
        ])
      ) as Record<string, Draft>,
    [variants]
  );
  const [drafts, setDrafts] = useState(initial);
  const { run, pending } = useAdminAction(saveVariantsAction, {
    onSuccess: () => router.refresh(),
  });

  const groups = useMemo(() => {
    const byColor = new Map<string, ProductVariant[]>();
    for (const variant of variants) {
      const key = variant.color ?? "No color";
      byColor.set(key, [...(byColor.get(key) ?? []), variant]);
    }
    return Array.from(byColor.entries());
  }, [variants]);

  const dirty = variants.filter((variant) => {
    const draft = drafts[variant.id];
    return (
      draft &&
      (draft.enabled !== variant.enabled || inputToCents(draft.price) !== variant.price)
    );
  });
  const invalid = dirty.filter((variant) => {
    const cents = inputToCents(drafts[variant.id].price);
    return cents === null || cents < 100;
  });

  const update = (id: string, patch: Partial<Draft>) =>
    setDrafts((current) => ({ ...current, [id]: { ...current[id], ...patch } }));

  const save = () =>
    run({
      productId,
      changes: dirty.map((variant) => ({
        id: variant.id,
        price: inputToCents(drafts[variant.id].price)!,
        enabled: drafts[variant.id].enabled,
      })),
    });

  if (variants.length === 0) {
    return (
      <div className="border border-dashed border-border px-6 py-12 text-center font-body text-sm text-muted">
        No variants yet. Run Sync from Printify to pull them in.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {groups.map(([color, rows]) => {
        const allEnabled = rows.every((variant) => drafts[variant.id]?.enabled);
        return (
          <div key={color} className="border border-border">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-carbon/60 px-4 py-3">
              <div className="flex items-center gap-3">
                {rows[0].colorHex && (
                  <span
                    className="h-4 w-4 border border-white/20"
                    style={{ backgroundColor: rows[0].colorHex }}
                    aria-hidden
                  />
                )}
                <span className="font-sub text-xs font-bold uppercase tracking-widest text-white">
                  {color}
                </span>
                <span className="font-mono text-xs text-muted">
                  {rows[0].printifyProductId}
                </span>
              </div>
              <button
                type="button"
                className={buttonClass.ghost}
                onClick={() =>
                  rows.forEach((variant) => update(variant.id, { enabled: !allEnabled }))
                }
              >
                {allEnabled ? "Disable all" : "Enable all"}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] font-body text-sm">
                <thead>
                  <tr className="text-left font-sub text-[10px] font-bold uppercase tracking-widest text-muted">
                    <th className="px-4 py-2">Size</th>
                    <th className="px-4 py-2">Retail price</th>
                    <th className="px-4 py-2 text-right">Printify cost</th>
                    <th className="px-4 py-2 text-right">Margin</th>
                    <th className="px-4 py-2">Status</th>
                    <th className="px-4 py-2 text-right">Enabled</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((variant) => {
                    const draft = drafts[variant.id];
                    const cents = inputToCents(draft.price);
                    const margin =
                      cents !== null && variant.cost !== null ? cents - variant.cost : null;
                    return (
                      <tr key={variant.id} className="border-t border-border/60">
                        <td className="px-4 py-2 font-mono text-white">{variant.size}</td>
                        <td className="px-4 py-2">
                          <label className="relative block w-28">
                            <span className="sr-only">
                              Price for {color} {variant.size}
                            </span>
                            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">
                              $
                            </span>
                            <input
                              inputMode="decimal"
                              value={draft.price}
                              onChange={(event) =>
                                update(variant.id, { price: event.target.value })
                              }
                              aria-invalid={cents === null || cents < 100 ? true : undefined}
                              className={`${inputClass} h-9 pl-6 font-mono`}
                            />
                          </label>
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-muted">
                          {variant.cost !== null ? formatCents(variant.cost) : "—"}
                        </td>
                        <td className={`px-4 py-2 text-right font-mono ${marginTone(margin)}`}>
                          {margin !== null ? formatCents(margin) : "—"}
                        </td>
                        <td className="px-4 py-2">
                          {variant.printifyRemoved ? (
                            <StatusBadge tone="danger">Gone from Printify</StatusBadge>
                          ) : !variant.available ? (
                            <StatusBadge tone="warning">Unavailable</StatusBadge>
                          ) : (
                            <StatusBadge tone="success">Available</StatusBadge>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right">
                          <input
                            type="checkbox"
                            checked={draft.enabled}
                            onChange={(event) =>
                              update(variant.id, { enabled: event.target.checked })
                            }
                            aria-label={`Enable ${color} ${variant.size}`}
                            className="h-4 w-4 accent-ignition"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-4 border-t border-border bg-void/95 py-4 backdrop-blur">
        <button
          type="button"
          onClick={save}
          disabled={pending || dirty.length === 0 || invalid.length > 0}
          className={buttonClass.primary}
        >
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Save variants
        </button>
        <button
          type="button"
          onClick={() => setDrafts(initial)}
          disabled={pending || dirty.length === 0}
          className={buttonClass.secondary}
        >
          Reset
        </button>
        <span className="font-body text-xs text-muted">
          {invalid.length > 0
            ? "Prices must be at least $1.00, e.g. 35 or 35.00."
            : dirty.length > 0
              ? `${dirty.length} unsaved change${dirty.length === 1 ? "" : "s"}`
              : "Margin is retail price minus Printify cost, before shipping and Stripe fees."}
        </span>
      </div>
    </div>
  );
}
