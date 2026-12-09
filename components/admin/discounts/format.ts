import type { Discount } from "@/lib/stripe/discounts";
import type { BadgeTone } from "@/components/admin/ui/StatusBadge";
import { formatCents } from "@/components/admin/orders/format";

export function discountValue(discount: Discount) {
  if (discount.percentOff != null) return `${discount.percentOff}% off`;
  if (discount.amountOff != null) {
    const currency = discount.currency && discount.currency !== "usd" ? ` ${discount.currency.toUpperCase()}` : "";
    return `${formatCents(discount.amountOff)}${currency} off`;
  }
  return "—";
}

export function discountRestrictions(discount: Discount) {
  const parts: string[] = [];
  if (discount.firstTimeTransaction) parts.push("First order only");
  if (discount.minimumAmount) parts.push(`Min ${formatCents(discount.minimumAmount)}`);
  return parts;
}

export function discountState(discount: Discount): { label: string; tone: BadgeTone } {
  if (!discount.active) return { label: "Inactive", tone: "neutral" };
  if (!discount.couponValid) return { label: "Coupon invalid", tone: "danger" };
  if (discount.expiresAt && new Date(discount.expiresAt).getTime() < Date.now()) {
    return { label: "Expired", tone: "warning" };
  }
  if (discount.maxRedemptions != null && discount.timesRedeemed >= discount.maxRedemptions) {
    return { label: "Used up", tone: "warning" };
  }
  return { label: "Active", tone: "success" };
}
