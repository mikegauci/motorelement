import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { requireServiceClient } from "@/lib/supabase/storage";
import { isStripeTestMode } from "@/lib/stripe/client";
import { createClient } from "@/lib/supabase/server";

export async function WorkQueue({ failed }: { failed: number }) {
  const db = await createClient();
  const count = { count: "exact", head: true } as const;
  const openPayouts = async (table: "creator_payouts" | "customers_corner_payouts") => {
    try {
      const result = await requireServiceClient().from(table).select("id", count)
        .eq("test_mode", isStripeTestMode()).eq("status", "open");
      return result.count;
    } catch { return null; }
  };
  const [artwork, messages, creators, owners] = await Promise.all([
    db.from("orders").select("id", count).eq("status", "awaiting_artwork"),
    db.from("contact_messages").select("id", count).eq("status", "new"),
    openPayouts("creator_payouts"),
    openPayouts("customers_corner_payouts"),
  ]);
  const tasks = [
    { label: "Failed fulfillments", total: failed, href: "/admin/orders?status=fulfillment_failed" },
    { label: "Awaiting artwork", total: artwork.count, href: "/admin/orders?status=awaiting_artwork" },
    { label: "New messages", total: messages.count, href: "/admin/messages?status=new" },
    { label: "Open creator payouts", total: creators, href: "/admin/creators/payouts" },
    { label: "Open owner payouts", total: owners, href: "/admin/customers-corner/payouts" },
  ];
  return (
    <section className="mb-6 rounded-xl border border-border bg-obsidian p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-heading">Needs attention <span className="ml-1 text-xs font-normal tracking-normal text-muted">All dates</span></h2>
        <Link className="text-sm text-muted hover:text-white" href="/admin/orders?status=attention">Review orders →</Link>
      </div>
      <div className="grid gap-1 lg:grid-cols-5">
        {tasks.map(({ label, total, href }) => (
          <Link key={href} href={href} className="group flex items-center gap-2 rounded-lg bg-carbon px-3 py-2 hover:ring-1 hover:ring-white/25 lg:flex-wrap">
            <strong className={`text-xl tabular-nums ${total ? "text-orange-300" : "text-muted"}`}>
              {total ?? <span aria-label="Count unavailable">—</span>}
            </strong>
            <span className="text-sm lg:order-last lg:w-full">{label}</span>
            <ArrowUpRight size={15} className="ml-auto text-muted group-hover:text-white"/>
          </Link>
        ))}
      </div>
    </section>
  );
}
