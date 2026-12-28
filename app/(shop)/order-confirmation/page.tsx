export const dynamic = "force-dynamic";

import { Suspense } from "react";
import { orderRef } from '@/lib/orders/orderRef'
import Link from "next/link";
import { cookies } from "next/headers";
import { Button } from "@/components/ui/Button";
import { AnalyticsEvent } from "@/components/shared/AnalyticsEvent";
import { ClearCartOnMount } from "@/components/shop/ClearCartOnMount";
import { ClearSavedCodeOnMount } from "@/components/shop/ClearSavedCodeOnMount";
import { SAVED_CODE_COOKIE, savedCodeFromLink } from "@/lib/conversion/savedCode";
import { RefreshWhilePending } from "@/components/shop/RefreshWhilePending";
import { getOrderByStripeSessionId } from "@/lib/supabase/queries/orders";
import { getStorefrontProductsByIds } from "@/lib/supabase/queries/products";
import {
  DOWNLOAD_ARTWORK_LABEL,
  orderItemDownloadLinks,
  PAID_ORDER_STATUSES,
} from "@/lib/shop/downloadArtwork";
import type { Order } from "@/types/order";
import { EXPRESS_DESIGNER_NOTE, shippingLabel } from "@/lib/shop/shipping";

import { OrderOffers } from "@/components/shop/OrderOffers";
import { ShareOrderItem } from "@/components/shop/share/ShareOrderItem";
import { shareableItemIds } from "@/lib/sharedDesigns/orderDesigns";
import { splitListingFee } from "@/lib/customersCorner/fees";
import { canShareDesigns } from "@/lib/sharedDesigns/settings";
import { OrderReferral } from "@/components/shop/referrals/OrderReferral";

const SESSION_ID_PATTERN = /^(cs_(test|live)_[A-Za-z0-9]{10,200}|offer_[a-f0-9]{64})$/;

function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function Shell({
  title,
  message,
  children,
}: {
  title: string;
  message: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-2xl px-6 py-24 text-center">
      <h1 className="font-heading text-display text-white">{title}</h1>
      <p className="mt-8 text-muted">{message}</p>
      {children}
      <Link href="/products" className="mt-6 inline-block">
        <Button variant="outline">Continue Shopping</Button>
      </Link>
    </div>
  );
}

async function productNames(order: Order) {
  const ids = Array.from(new Set((order.items ?? []).map((item) => item.productId)));
  const { data } = await getStorefrontProductsByIds(ids);
  return new Map((data ?? []).map((product) => [product.id, product.name]));
}

export default async function OrderConfirmationPage({
  searchParams: pendingSearchParams,
}: {
  searchParams: Promise<{ session_id?: string }>;
}) {
  const searchParams = await pendingSearchParams;
  const sessionId = searchParams.session_id;

  if (!sessionId || !SESSION_ID_PATTERN.test(sessionId)) {
    return <Shell title="ORDER NOT FOUND" message="No checkout session found." />;
  }

  const { data: order, error } = await getOrderByStripeSessionId(sessionId);

  if (error) {
    return (
      <Shell
        title="ORDER RECEIVED"
        message="We could not load your order details right now. Please check your email for confirmation."
      />
    );
  }

  if (!order) {
    return <Shell title="ORDER NOT FOUND" message="We could not find this order." />;
  }

  if (order.status === "pending") {
    return (
      <Shell
        title="CONFIRMING PAYMENT"
        message="Your payment is being confirmed. This page updates automatically."
      >
        <RefreshWhilePending />
      </Shell>
    );
  }

  if (order.status === "expired" || order.status === "cancelled") {
    return (
      <Shell
        title="CHECKOUT NOT COMPLETED"
        message="This checkout was not completed and you have not been charged. Your cart is still saved."
      />
    );
  }

  const isPaid = PAID_ORDER_STATUSES.includes(order.status);
  const isRefunded = order.status === "refunded";
  const [names, shareable] = await Promise.all([
    productNames(order),
    canShareDesigns().then((allowed) => (allowed ? shareableItemIds([order]) : new Set<string>())),
  ]);
  const items = order.items ?? [];
  const hasDesignerItems = items.some((item) => item.illustrationMode === "designer");
  const savedCode = savedCodeFromLink((await cookies()).get(SAVED_CODE_COOKIE)?.value);
  const usedSavedCode = isPaid && !!savedCode && order.discountCode?.toUpperCase() === savedCode;

  return (
    <div className="mx-auto max-w-2xl px-6 py-24">
      {isPaid && !order.offerParentId && <ClearCartOnMount />}
      {isPaid && !isRefunded && (
        <AnalyticsEvent
          name="purchase"
          onceKey={`purchase:${order.id}`}
          params={{
            offer_stage: order.offerStage ?? undefined,
            transaction_id: order.id,
            currency: "USD",
            value: (order.total - order.amountDiscount) / 100,
            shipping: order.amountShipping / 100,
            items: items.map((item) => ({
              item_id: item.productId,
              item_name: item.customization?.listing?.name ?? names.get(item.productId) ?? item.productId,
              price: item.price / 100,
              quantity: item.quantity,
            })),
          }}
        />
      )}
      {usedSavedCode && <ClearSavedCodeOnMount />}
      <div className="text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-ignition/20 text-3xl">
          &#10003;
        </div>
        <h1 className="mt-6 font-heading text-display text-white">
          {isRefunded ? "ORDER REFUNDED" : "ORDER CONFIRMED"}
        </h1>
        <p className="mt-4 font-body text-sm text-muted">
          {isRefunded
            ? "This order has been refunded."
            : `Thank you for your purchase.${order.customerEmail ? ` We'll send updates to ${order.customerEmail}.` : ""}`}
        </p>
        {isPaid && hasDesignerItems && items.some(item => item.illustrationMode === "designer" && !item.artworkApprovedAt) && (
          <p className="mt-2 font-body text-sm text-muted">
            Our designer is working on your illustration. We&apos;ll be in touch
            before it goes to print.
          </p>
        )}
        <p className="mt-2 font-mono text-xs text-muted">
          Order {orderRef(order)}
        </p>
      </div>

      {isPaid && !order.offerParentId && <Suspense fallback={null}><OrderOffers order={order} /></Suspense>}

      <div className="mt-12 border border-border bg-obsidian p-8">
        <h2 className="font-heading text-2xl text-white">ORDER DETAILS</h2>

        <div className="mt-6 divide-y divide-border">
          {items.map((item) => {
            const { lineTotal, listingFee } = splitListingFee(item);
            const links = isPaid ? orderItemDownloadLinks(item, sessionId) : [];
            const label = [
              item.customization?.listing?.name ?? names.get(item.productId) ?? "Item",
              item.color,
              `Size ${item.size}`,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <div key={item.id} className="py-4">
                <div className="flex justify-between">
                  <div>
                    <p className="font-body text-sm text-white">{label}</p>
                    <p className="font-sub text-xs font-bold uppercase tracking-widest text-muted">
                      Qty {item.quantity}
                      {item.illustrationMode === "designer" ? " · Designer illustration" : ""}
                      {item.downloadArtwork ? ` · ${DOWNLOAD_ARTWORK_LABEL}` : ""}
                    </p>
                  </div>
                  <p className="font-mono text-sm text-white">
                    {formatPrice(lineTotal)}
                  </p>
                </div>
                {listingFee && (
                  <div className="mt-2 flex justify-between gap-4 font-body text-sm text-muted">
                    <span>{listingFee.label}</span>
                    <span className="font-mono">{formatPrice(listingFee.amount)}</span>
                  </div>
                )}
                {(links.length > 0 || shareable.has(item.id)) && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {links.map((link) => (
                      <a
                        key={link.label}
                        href={link.url}
                        className="border border-border px-3 py-2 font-sub text-xs font-bold uppercase tracking-widest text-white hover:border-ignition"
                      >
                        Download {link.label}
                      </a>
                    ))}
                    {shareable.has(item.id) && (
                      <ShareOrderItem itemId={item.id} itemName={label} access={{ via: "order", sessionId }} />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-6 border-t border-border pt-6">
          {(order.amountShipping > 0 || order.shippingMethod === "express") && (
            <div className="mb-3 flex justify-between font-body text-sm text-muted">
              <span>{shippingLabel(order.shippingMethod)}</span>
              <span>{formatPrice(order.amountShipping)}</span>
            </div>
          )}
          {order.shippingMethod === "express" && (
            <p className="mb-3 font-body text-xs text-muted">
              Express delivery to the US takes under a week once your order is printed.
              {(order.items ?? []).some((item) => item.illustrationMode === "designer")
                ? ` ${EXPRESS_DESIGNER_NOTE}`
                : ""}
            </p>
          )}
          {order.amountDiscount > 0 && (
            <div className="mb-3 flex justify-between font-body text-sm text-muted">
              <span>Discount{order.discountCode ? ` (${order.discountCode})` : ""}</span>
              <span>−{formatPrice(order.amountDiscount)}</span>
            </div>
          )}
          <div className="flex justify-between font-heading text-xl">
            <span className="text-white">TOTAL</span>
            <span className="text-white">{formatPrice(order.total - order.amountDiscount)}</span>
          </div>
          {order.giftCardAmount > 0 && (
            <>
              <div className="mt-3 flex justify-between font-body text-sm text-muted">
                <span>Paid with gift card</span>
                <span>{formatPrice(order.giftCardAmount)}</span>
              </div>
              <div className="mt-2 flex justify-between font-body text-sm text-muted">
                <span>Paid by card</span>
                <span>{formatPrice(order.total - order.amountDiscount - order.giftCardAmount)}</span>
              </div>
            </>
          )}
        </div>
      </div>

      {isPaid && !isRefunded && !order.offerParentId && order.customerEmail && (
        <Suspense fallback={null}>
          <OrderReferral email={order.customerEmail} />
        </Suspense>
      )}

      <p className="mt-8 text-center font-body text-sm text-muted">
        Check this order anytime on{" "}
        <Link href="/track-order" className="text-white underline hover:text-ignition">
          Track your order
        </Link>{" "}
        with your email and order number, or{" "}
        <Link href="/login" className="text-white underline hover:text-ignition">
          get a sign-in link
        </Link>{" "}
        to see all your orders.
      </p>

      <div className="mt-8 text-center">
        <Link href="/products">
          <Button variant="outline">Continue Shopping</Button>
        </Link>
      </div>
    </div>
  );
}
