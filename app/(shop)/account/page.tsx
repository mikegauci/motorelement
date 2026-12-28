import { HistoricalOrders } from "@/components/orders/HistoricalOrders";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/shop/orders/SignOutButton";
import {
  CustomerOrderDetails,
  OrderStatusBadge,
} from "@/components/shop/orders/CustomerOrderDetails";
import { AccountDesigns } from "@/components/shop/corner/AccountDesigns";
import { AccountCreator } from "@/components/shop/creators/AccountCreator";
import { AccountReferrals } from "@/components/shop/referrals/AccountReferrals";
import { AccountSharedLinks } from "@/components/shop/share/AccountSharedLinks";
import { shareableItemIds } from "@/lib/sharedDesigns/orderDesigns";
import { canShareDesigns } from "@/lib/sharedDesigns/settings";
import { toCustomerOrderViews } from "@/lib/orders/customerOrderView";
import { getCustomerOrdersByEmail } from "@/lib/supabase/queries/orders";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My account | Motor Element",
  robots: { index: false, follow: false },
};

function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

export default async function AccountPage({ searchParams: pendingSearchParams }: { searchParams: Promise<{ historyPage?: string; listed?: string }> }) {
  const searchParams = await pendingSearchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.email_confirmed_at || !user.email) {
    redirect("/login?next=/account");
  }

  const email = user.email ?? "";
  const { data: orders, error } = email
    ? await getCustomerOrdersByEmail(email)
    : { data: [], error: null };
  const [views, shareable] = orders
    ? await Promise.all([
        toCustomerOrderViews(orders),
        canShareDesigns().then((allowed) => (allowed ? shareableItemIds(orders) : undefined)),
      ])
    : [[], undefined];

  return (
    <div className="mx-auto max-w-3xl px-6 py-24">
      <div className="flex items-center justify-between">
        <h1 className="font-heading text-display text-white">MY ACCOUNT</h1>
        <SignOutButton />
      </div>

      <div className="mt-8 border border-border bg-obsidian p-6">
        <p className="font-sub text-xs font-bold uppercase tracking-widest text-muted">
          Email
        </p>
        <p className="mt-1 font-body text-sm text-white">{email}</p>
      </div>

      <Suspense fallback={null}>
        <AccountCreator />
      </Suspense>

      <Suspense fallback={null}>
        <AccountReferrals email={email} />
      </Suspense>

      <Suspense fallback={null}>
        <AccountDesigns email={email} justPaid={searchParams.listed === "1"} />
      </Suspense>

      <Suspense fallback={null}>
        <AccountSharedLinks email={email} />
      </Suspense>

      <div className="mt-12">
        <h2 className="font-heading text-2xl text-white">ORDER HISTORY</h2>

        {error ? (
          <p className="mt-4 text-sm text-muted">
            We couldn&apos;t load your orders right now. Please refresh in a moment.
          </p>
        ) : views.length === 0 ? (
          <p className="mt-4 text-sm text-muted">
            No orders for this email yet.{" "}
            <Link href="/products" className="text-white underline hover:text-ignition">
              Start designing
            </Link>
            .
          </p>
        ) : (
          <div className="mt-6 space-y-4">
            {views.map((order, index) => (
              <details
                key={order.number}
                open={index === 0}
                className="border border-border bg-obsidian"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-6">
                  <div>
                    <p className="font-mono text-sm text-white">#{order.number}</p>
                    <p className="mt-1 font-body text-xs text-muted">
                      {new Date(order.placedAt).toLocaleDateString()} · {order.items.length}{" "}
                      {order.items.length === 1 ? "item" : "items"}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <p className="font-mono text-sm text-white">{formatPrice(order.total)}</p>
                    <OrderStatusBadge order={order} />
                  </div>
                </summary>
                <div className="border-t border-border p-6">
                  <CustomerOrderDetails order={order} shareable={shareable} />
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
      <h2 className="mt-12 font-heading text-2xl text-white">PREVIOUS SHOPIFY PURCHASES</h2>
      {user.email_confirmed_at && email && <HistoricalOrders email={email} page={Math.max(1, Math.min(100000, Number.parseInt(searchParams.historyPage || "1", 10) || 1))} />}
    </div>
  );
}
