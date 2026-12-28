import Image from "next/image";
import { ShareOrderItem } from "@/components/shop/share/ShareOrderItem";
import type { CustomerOrderView } from "@/lib/orders/customerOrderView";

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function formatDate(value: string | null) {
  return value ? DATE_FORMAT.format(new Date(value)) : null;
}

const STEPS = ["Confirmed", "In production", "Shipped", "Delivered"] as const;

function stepIndex(order: CustomerOrderView) {
  if (order.status === "delivered") return 3;
  if (order.status === "shipped") return 2;
  if (order.status === "in_production") return 1;
  return 0;
}

export function OrderStatusBadge({ order }: { order: CustomerOrderView }) {
  const tone =
    order.status === "fulfillment_failed" || order.status === "refunded"
      ? "text-ignition"
      : "text-white";
  return (
    <span
      className={`inline-block bg-carbon px-2 py-1 font-sub text-xs font-bold uppercase tracking-widest ${tone}`}
    >
      {order.statusLabel}
    </span>
  );
}

function Progress({ order }: { order: CustomerOrderView }) {
  if (order.status === "refunded" || order.status === "fulfillment_failed") return null;
  const current = stepIndex(order);
  return (
    <ol className="mt-6 grid grid-cols-4 gap-2" aria-label="Order progress">
      {STEPS.map((step, index) => (
        <li key={step}>
          <div className={`h-1 ${index <= current ? "bg-ignition" : "bg-border"}`} />
          <p
            className={`mt-2 font-sub text-[10px] font-bold uppercase tracking-widest ${
              index <= current ? "text-white" : "text-muted"
            }`}
            aria-current={index === current ? "step" : undefined}
          >
            {step}
          </p>
        </li>
      ))}
    </ol>
  );
}

export function CustomerOrderDetails({
  order,
  shareable,
}: {
  order: CustomerOrderView;
  shareable?: Set<string>;
}) {
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-sm text-white">Order #{order.number}</p>
          <p className="mt-1 font-body text-xs text-muted">
            Placed {formatDate(order.placedAt)}
            {order.shippedAt ? ` · Shipped ${formatDate(order.shippedAt)}` : ""}
            {order.deliveredAt ? ` · Delivered ${formatDate(order.deliveredAt)}` : ""}
          </p>
        </div>
        <OrderStatusBadge order={order} />
      </div>

      {order.statusMessage && (
        <p className="mt-4 font-body text-sm text-muted">{order.statusMessage}</p>
      )}

      <Progress order={order} />

      {order.tracking.length > 0 && (
        <div className="mt-6 border border-border bg-carbon p-4">
          <p className="font-sub text-xs font-bold uppercase tracking-widest text-muted">
            Tracking
          </p>
          <ul className="mt-2 space-y-1">
            {order.tracking.map((parcel) => (
              <li key={parcel.number} className="font-body text-sm text-white">
                {parcel.carrier ? `${parcel.carrier}: ` : ""}
                {parcel.url ? (
                  <a
                    href={parcel.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-ignition"
                  >
                    {parcel.number}
                  </a>
                ) : (
                  <span className="font-mono">{parcel.number}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-6 divide-y divide-border">
        {order.items.map((item) => (
          <div key={item.id} className="flex gap-4 py-4">
            {item.imageUrl ? (
              <Image
                src={item.imageUrl}
                alt={item.name}
                width={72}
                height={72}
                unoptimized
                className="h-[72px] w-[72px] shrink-0 border border-border bg-carbon object-cover"
              />
            ) : (
              <div className="h-[72px] w-[72px] shrink-0 border border-border bg-carbon" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-4">
                <div>
                  <p className="font-body text-sm text-white">{item.name}</p>
                  <p className="font-sub text-xs font-bold uppercase tracking-widest text-muted">
                    {item.details} · Qty {item.quantity}
                  </p>
                </div>
                <p className="font-mono text-sm text-white">{formatPrice(item.lineTotal)}</p>
              </div>
              {item.listingFee && (
                <div className="mt-2 flex justify-between gap-4 font-body text-sm text-muted">
                  <span>{item.listingFee.label}</span>
                  <span className="font-mono">{formatPrice(item.listingFee.amount)}</span>
                </div>
              )}
              {(item.downloads.length > 0 || shareable?.has(item.id)) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {item.downloads.map((link) => (
                    <a
                      key={link.label}
                      href={link.url}
                      className="border border-border px-3 py-2 font-sub text-xs font-bold uppercase tracking-widest text-white hover:border-ignition"
                    >
                      Download {link.label}
                    </a>
                  ))}
                  {shareable?.has(item.id) && (
                    <ShareOrderItem itemId={item.id} itemName={item.name} access={{ via: "account" }} />
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-2 border-t border-border pt-4">
        {order.shipping && (
          <div className="mb-2 flex justify-between font-body text-sm text-muted">
            <span>{order.shipping.label}</span>
            <span>{formatPrice(order.shipping.amount)}</span>
          </div>
        )}
        {order.discount > 0 && (
          <div className="mb-2 flex justify-between font-body text-sm text-muted">
            <span>Discount{order.discountCode ? ` (${order.discountCode})` : ""}</span>
            <span>−{formatPrice(order.discount)}</span>
          </div>
        )}
        <div className="flex justify-between font-heading text-xl text-white">
          <span>TOTAL</span>
          <span>{formatPrice(order.total)}</span>
        </div>
        {order.giftCard > 0 && (
          <>
            <div className="mt-2 flex justify-between font-body text-sm text-muted">
              <span>Paid with gift card</span>
              <span>{formatPrice(order.giftCard)}</span>
            </div>
            <div className="mt-2 flex justify-between font-body text-sm text-muted">
              <span>Paid by card</span>
              <span>{formatPrice(order.total - order.giftCard)}</span>
            </div>
          </>
        )}
        {order.refunded > 0 && (
          <div className="mt-2 flex justify-between font-body text-sm text-ignition">
            <span>Refunded</span>
            <span>{formatPrice(order.refunded)}</span>
          </div>
        )}
      </div>
    </div>
  );
}
