import { Lock, RefreshCcw, Star, Truck } from "lucide-react";
import {
  PRODUCT_RATING,
  PRODUCTION_DAYS,
  SHIPPING_DAYS,
} from "@/lib/shop/productContent";

const items = [
  {
    icon: RefreshCcw,
    title: "Free reprint if anything's wrong",
    text: "Print defect, damage or a mismatch with your design? We reprint or refund.",
  },
  {
    icon: Truck,
    title: `Made in ${PRODUCTION_DAYS}`,
    text: `Then ships in ${SHIPPING_DAYS}, with tracking.`,
  },
  {
    icon: Lock,
    title: "Secure checkout",
    text: "Payments are processed by Stripe. We never see your card details.",
  },
];

export default function TrustBlock() {
  const rating = PRODUCT_RATING;
  return (
    <div className="mt-6 border border-border bg-obsidian p-4">
      {rating && (
        <p className="mb-3 flex items-center gap-2 font-body text-sm text-white">
          <span className="flex text-ignition" aria-hidden>
            {Array.from({ length: 5 }, (_, i) => (
              <Star
                key={i}
                size={14}
                fill={i < Math.round(rating.value) ? "currentColor" : "none"}
              />
            ))}
          </span>
          {rating.value.toFixed(1)} from {rating.count} {rating.source} reviews
        </p>
      )}
      <ul className="grid gap-3">
        {items.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex gap-3">
            <Icon size={18} strokeWidth={1.75} className="mt-0.5 shrink-0 text-ignition" />
            <div>
              <p className="font-sub text-xs font-bold uppercase tracking-widest text-white">
                {title}
              </p>
              <p className="mt-0.5 font-body text-xs leading-relaxed text-muted">{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
