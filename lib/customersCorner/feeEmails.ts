import { emailFrom, emailReplyTo, siteUrl } from "@/lib/email/layout";
import { getResend, reportEmailFailure } from "@/lib/email/resend";
import { sendAdminAlert } from "@/lib/email/sendAdminAlert";
import { renderDesignListedEmail } from "@/lib/email/templates/cornerEmails";
import { formatCents } from "@/lib/shop/upsells";
import type { Order } from "@/types/order";
import { brandName } from "./brands";
import { CORNER_ADMIN_PATH, LISTING_TYPE_LABELS, listingPath, type ListingType } from "./path";
import type { FeeRow } from "./listingFees";

export function feeCar(fee: FeeRow) {
  return [fee.year, fee.brand && brandName(fee.brand), fee.model].filter(Boolean).join(" ") || "Unknown car";
}

function lines(fee: FeeRow, order: Order | null): [string, string | null][] {
  return [
    ["Car", feeCar(fee)],
    ["Sold as", fee.product_types.map((type) => LISTING_TYPE_LABELS[type as ListingType]).join(", ")],
    ["Fee", `${formatCents(fee.amount)}, ${fee.paid_with === "order" ? "paid with the order" : "paid from the account"}`],
    ["Customer", order?.customerEmail ?? null],
  ];
}

export async function alertReview(fee: FeeRow, order: Order, reason: string) {
  await sendAdminAlert({
    subject: "A paid design needs a look before it goes live",
    link: { label: "Review the design", path: `${CORNER_ADMIN_PATH}/review/${fee.id}` },
    lines: [...lines(fee, order), ["Why", reason], ["Next step", "Correct the details and list it, or turn it down and refund the fee."]],
  });
}

export async function alertRefundDue(fee: FeeRow, order: Order | null, reason: string): Promise<boolean> {
  return sendAdminAlert({
    subject: `Refund a listing fee of ${formatCents(fee.amount - fee.amount_refunded)}`,
    orderId: order?.id,
    lines: [
      ...lines(fee, order),
      ["Why", reason],
      ["Stripe payment", fee.paid_with === "account" ? fee.stripe_payment_id : null],
      [
        "Next step",
        fee.paid_with === "account"
          ? "Refund this payment in Stripe. The design never went live."
          : "Refund this amount on the order page, less any discount on the order. The design never went live.",
      ],
    ],
  });
}

export async function sendListedEmails(fee: FeeRow, order: Order, listing: { id: string; slug: string; brand: string }) {
  await sendAdminAlert({
    subject: `New design in Customer's Corner: ${feeCar(fee)}`,
    link: { label: "Open listing", path: `${CORNER_ADMIN_PATH}/${listing.id}` },
    lines: lines(fee, order),
  });
  if (!order.customerEmail) return;
  try {
    const { error } = await getResend().emails.send(
      {
        from: emailFrom(),
        to: order.customerEmail,
        replyTo: emailReplyTo(),
        ...renderDesignListedEmail({
          name: fee.first_name ?? "",
          car: feeCar(fee),
          types: fee.product_types.map((type) => LISTING_TYPE_LABELS[type as ListingType]),
          url: `${siteUrl()}${listingPath(listing)}`,
          accountUrl: `${siteUrl()}/account`,
        }),
      },
      { idempotencyKey: `corner-listed/${fee.id}` }
    );
    if (error) await reportEmailFailure("corner_listed", error);
  } catch (error) {
    await reportEmailFailure("corner_listed", error);
  }
}
