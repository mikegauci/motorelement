import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { RefreshWhilePending } from "@/components/shop/RefreshWhilePending";
import { Button } from "@/components/ui/Button";
import { formatDay, formatGiftValue, purchaseReference, SEND_TIME } from "@/lib/giftCards/options";
import { getGiftCardPurchaseBySession } from "@/lib/giftCards/purchases";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Gift card order | Motor Element",
  robots: { index: false, follow: false },
};

function Shell({ title, message, children }: { title: string; message: string; children?: ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-6 py-24 text-center">
      <h1 className="font-heading text-[44px] leading-none text-white md:text-display">{title}</h1>
      <p className="mt-8 text-white/80">{message}</p>
      {children}
      <Link href="/products" className="mt-8 inline-block">
        <Button variant="outline">Continue shopping</Button>
      </Link>
    </div>
  );
}

export default async function GiftCardConfirmationPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string }>;
}) {
  const { session_id: sessionId } = await searchParams;
  const purchase =
    typeof sessionId === "string" && /^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(sessionId)
      ? await getGiftCardPurchaseBySession(sessionId)
      : null;

  if (!purchase) {
    return <Shell title="Order not found" message="We couldn't find this gift card order. Your receipt email has the details." />;
  }
  if (purchase.status === "pending") {
    return (
      <Shell title="Confirming payment" message="Your payment is being confirmed. This page updates automatically.">
        <RefreshWhilePending />
      </Shell>
    );
  }
  if (purchase.status === "refunded") {
    return <Shell title="Refunded" message="This gift card was refunded and can no longer be used." />;
  }

  const value = formatGiftValue(purchase.amount - purchase.amount_refunded);
  return (
    <Shell
      title="Gift card ordered"
      message={
        purchase.deliver_on
          ? `We'll email the ${value} gift card to ${purchase.recipient_name} on ${formatDay(purchase.deliver_on)} at ${SEND_TIME}.`
          : `We're emailing the ${value} gift card to ${purchase.recipient_name} now.`
      }
    >
      <p className="mt-4 text-white/80">
        Your receipt is on its way too, with a link to print the card. Your reference is{" "}
        <span className="font-mono text-white">{purchaseReference(purchase.purchase_number)}</span>.
      </p>
    </Shell>
  );
}
