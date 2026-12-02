export const dynamic = "force-dynamic";

import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { ClearCartOnMount } from "@/components/shop/ClearCartOnMount";
import { RefreshWhilePending } from "@/components/shop/RefreshWhilePending";
import { getOrderByStripeSessionId } from "@/lib/supabase/queries/orders";
import { getProductsByIds } from "@/lib/supabase/queries/products";
import { DOWNLOAD_ARTWORK_LABEL } from "@/lib/shop/downloadArtwork";
import type { Order, OrderItem, OrderStatus } from "@/types/order";

const SESSION_ID_PATTERN = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/;

const PAID_STATUSES: OrderStatus[] = [
  "paid",
  "awaiting_artwork",
  "in_production",
  "shipped",
  "delivered",
  "fulfillment_failed",
];

function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function withDownloadName(url: string, filename: string) {
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}download=${encodeURIComponent(filename)}`;
}

function downloadLinks(item: OrderItem, index: number) {
  if (!item.downloadArtwork) return [];
  const c = item.customization ?? {};
  const prefix = `motor-element-${index + 1}`;
  return [
    c.downloadFullUrl && { label: "Full design", url: withDownloadName(c.downloadFullUrl, `${prefix}-full.png`) },
    c.downloadCarOnlyUrl && { label: "Car only", url: withDownloadName(c.downloadCarOnlyUrl, `${prefix}-car.png`) },
    c.downloadTextUrl && { label: "Text layer", url: withDownloadName(c.downloadTextUrl, `${prefix}-text.png`) },
  ].filter((link): link is { label: string; url: string } => Boolean(link));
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
  const { data } = await getProductsByIds(ids);
  return new Map((data ?? []).map((product) => [product.id, product.name]));
}

export default async function OrderConfirmationPage({
  searchParams,
}: {
  searchParams: { session_id?: string };
}) {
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

  const isPaid = PAID_STATUSES.includes(order.status);
  const isRefunded = order.status === "refunded";
  const names = await productNames(order);
  const items = order.items ?? [];
  const hasDesignerItems = items.some((item) => item.illustrationMode === "designer");

  return (
    <div className="mx-auto max-w-2xl px-6 py-24">
      {isPaid && <ClearCartOnMount />}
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
        {isPaid && hasDesignerItems && (
          <p className="mt-2 font-body text-sm text-muted">
            Our designer is working on your illustration. We&apos;ll be in touch
            before it goes to print.
          </p>
        )}
        <p className="mt-2 font-mono text-xs text-muted">
          Order {order.id.slice(0, 8).toUpperCase()}
        </p>
      </div>

      <div className="mt-12 border border-border bg-obsidian p-8">
        <h2 className="font-heading text-2xl text-white">ORDER DETAILS</h2>

        <div className="mt-6 divide-y divide-border">
          {items.map((item, index) => {
            const links = isPaid ? downloadLinks(item, index) : [];
            const label = [
              names.get(item.productId) ?? "Item",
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
                    {formatPrice(item.lineTotal)}
                  </p>
                </div>
                {links.length > 0 && (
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
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-6 border-t border-border pt-6">
          <div className="flex justify-between font-heading text-xl">
            <span className="text-white">TOTAL</span>
            <span className="text-white">{formatPrice(order.total)}</span>
          </div>
        </div>
      </div>

      <div className="mt-8 text-center">
        <Link href="/products">
          <Button variant="outline">Continue Shopping</Button>
        </Link>
      </div>
    </div>
  );
}
