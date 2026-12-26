import Link from "next/link";
import type { ReactNode } from "react";
import type { CommissionState, CreatorDashboard } from "@/lib/creators/dashboard";
import {
  CREATOR_COMMISSION_PERCENT,
  CREATOR_DASHBOARD_PATH,
  CREATOR_LEAVING_MINIMUM,
  CREATOR_LINK_DAYS,
  CREATOR_MINIMUM_PAYOUT,
  CREATOR_PAYABLE_DAYS,
  CREATOR_PERCENT_OFF,
  CREATORS_PATH,
} from "@/lib/creators/terms";
import { formatPrice } from "@/lib/email/layout";
import { CopyField } from "./CopyField";

const STATES: Record<CommissionState, { label: string; className: string }> = {
  pending: { label: "Pending", className: "text-white/80" },
  ready: { label: "Ready", className: "text-emerald-400" },
  in_payout: { label: "In a payout", className: "text-emerald-400" },
  comes_off: { label: "Comes off your next payout", className: "text-yellow-200" },
  refunded: { label: "Refunded", className: "text-muted" },
  cancelled: { label: "Cancelled", className: "text-muted" },
};

const linkClass = "text-white underline underline-offset-2 hover:text-ignition";

function formatDay(day: string) {
  return new Date(day).toLocaleDateString("en-US", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-12">
      <h2 className="font-heading text-2xl text-white">{title}</h2>
      {children}
    </section>
  );
}

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="border border-border bg-obsidian p-4 sm:p-5">
      <dt className="font-sub text-xs font-bold uppercase tracking-widest text-muted">{label}</dt>
      <dd className="mt-2 font-heading text-3xl leading-none text-white">{value}</dd>
      {note && <dd className="mt-2 text-xs leading-relaxed text-muted">{note}</dd>}
    </div>
  );
}

function CodeAndLink({ dashboard }: { dashboard: CreatorDashboard }) {
  if (!dashboard.active) {
    return (
      <div className="mt-8 border border-yellow-500/40 bg-yellow-900/20 p-6 text-sm leading-relaxed text-yellow-200">
        <p>
          Your code <span className="font-mono">{dashboard.code}</span> is paused, so your code and link no longer work.
        </p>
        <p className="mt-2">You keep what you earned, and we&apos;ll pay anything over {CREATOR_LEAVING_MINIMUM}.</p>
      </div>
    );
  }
  return (
    <div className="mt-8 border border-border bg-obsidian p-6">
      <CopyField label="Your code" value={dashboard.code} />
      <div className="mt-4">
        <CopyField label="Your link" value={dashboard.url} />
      </div>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Followers get {CREATOR_PERCENT_OFF}% off. The link remembers your code for {CREATOR_LINK_DAYS} days. Label every
        post as an ad, for example with #ad.
      </p>
    </div>
  );
}

function payoutNote({ balance, minimum, active }: CreatorDashboard) {
  if (balance.owedBack > 0) {
    return `Orders we already paid you for were refunded, so ${formatPrice(balance.owedBack)} comes off your next payout.`;
  }
  if (balance.sending > 0) return `We're sending you ${formatPrice(balance.sending)} now.`;
  if (balance.ready >= minimum) return `You have ${formatPrice(balance.ready)} ready, so you're in the next payout.`;
  if (!active) return null;
  return `You need ${formatPrice(minimum - balance.ready)} more ready to be paid.`;
}

function Orders({ orders }: { orders: CreatorDashboard["orders"] }) {
  if (orders.total === 0) {
    return <p className="mt-4 text-sm text-muted">No orders with your code yet. They show up here once they&apos;re paid.</p>;
  }
  return (
    <>
      <ul className="mt-6 divide-y divide-border border border-border bg-obsidian">
        {orders.rows.map((order, index) => (
          <li key={index} className="flex items-start justify-between gap-4 p-4 text-sm">
            <div>
              <p className="text-white">{formatDay(order.day)}</p>
              <p className={`mt-1 ${STATES[order.state].className}`}>{STATES[order.state].label}</p>
              {order.readyFrom && <p className="mt-1 text-xs text-muted">Ready on {formatDay(order.readyFrom)}</p>}
            </div>
            <div className="text-right">
              <p className="font-mono text-white">{formatPrice(order.commission)}</p>
              {order.original !== null && <p className="mt-1 text-xs text-muted">Was {formatPrice(order.original)}</p>}
            </div>
          </li>
        ))}
      </ul>
      {orders.pages > 1 && (
        <nav aria-label="Order pages" className="mt-4 flex items-center justify-between gap-4 text-sm text-muted">
          {orders.page > 1 ? (
            <Link href={`${CREATOR_DASHBOARD_PATH}?page=${orders.page - 1}`} className={linkClass}>
              Newer
            </Link>
          ) : (
            <span />
          )}
          <span>
            Page {orders.page} of {orders.pages}
          </span>
          {orders.page < orders.pages ? (
            <Link href={`${CREATOR_DASHBOARD_PATH}?page=${orders.page + 1}`} className={linkClass}>
              Older
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}

function Payouts({ payouts }: { payouts: CreatorDashboard["payouts"] }) {
  if (payouts.length === 0) return <p className="mt-4 text-sm text-muted">No payouts yet.</p>;
  return (
    <ul className="mt-6 divide-y divide-border border border-border bg-obsidian">
      {payouts.map((payout, index) => (
        <li key={index} className="flex items-start justify-between gap-4 p-4 text-sm">
          <div className="min-w-0">
            <p className="text-white">{formatDay(payout.day)}</p>
            <p className="mt-1 break-words text-muted">
              {payout.paid ? "Paid" : "Being sent"}
              {payout.paypal && ` to ${payout.paypal}`}
            </p>
          </div>
          <p className="font-mono text-white">{formatPrice(payout.amount)}</p>
        </li>
      ))}
    </ul>
  );
}

export function CreatorDashboardView({ dashboard }: { dashboard: CreatorDashboard }) {
  const { balance, clicks, orders, payouts, paypal } = dashboard;
  const note = payoutNote(dashboard);
  return (
    <>
      <CodeAndLink dashboard={dashboard} />

      <Section title="EARNINGS">
        <dl className="mt-6 grid gap-3 sm:grid-cols-3">
          <Figure label="Pending" value={formatPrice(balance.pending)} note="Waiting for delivery and the refund period" />
          <Figure label="Ready" value={formatPrice(balance.ready)} note="Can go in your next payout" />
          <Figure label="Paid" value={formatPrice(balance.paid)} note="Sent to your PayPal so far" />
        </dl>
        {note && <p className="mt-4 text-sm text-white">{note}</p>}
        <div className="mt-4 space-y-2 text-sm leading-relaxed text-muted">
          <p>
            You earn {CREATOR_COMMISSION_PERCENT}% of what people pay for products. It&apos;s pending until{" "}
            {CREATOR_PAYABLE_DAYS} days after delivery, then it&apos;s ready. A refund lowers or cancels it.
          </p>
          <p>
            We pay by PayPal in US dollars on the first Monday of the month
            {dashboard.active
              ? `, once at least ${CREATOR_MINIMUM_PAYOUT} is ready. Smaller amounts carry over.`
              : `. Your code is paused, so we pay anything over ${CREATOR_LEAVING_MINIMUM}.`}{" "}
            <Link href={`${CREATORS_PATH}#terms`} className={linkClass}>
              Full terms
            </Link>
          </p>
        </div>
      </Section>

      <Section title="PAYOUTS">
        <Payouts payouts={payouts} />
        {paypal && (
          <p className="mt-4 text-sm leading-relaxed text-muted">
            We pay to {paypal}. To change it,{" "}
            <Link href="/contact" className={linkClass}>
              contact us
            </Link>
            . We&apos;ll email you a link to confirm the new address.
          </p>
        )}
      </Section>

      <Section title="CLICKS AND ORDERS">
        <dl className="mt-6 grid gap-3 sm:grid-cols-3">
          <Figure label="Clicks, 30 days" value={clicks.recent.toLocaleString("en-US")} />
          <Figure label="Clicks, total" value={clicks.total.toLocaleString("en-US")} />
          <Figure label="Orders, total" value={orders.total.toLocaleString("en-US")} />
        </dl>
        <p className="mt-4 text-sm leading-relaxed text-muted">
          Clicks on your link, counted since {formatDay(clicks.since)}. The same person can count more than once.
        </p>
        <Orders orders={orders} />
      </Section>
    </>
  );
}
