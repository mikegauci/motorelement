import { getStripe, Stripe } from "./client";
import type { PricedLine } from "@/lib/checkout/pricing";
import {
  DOWNLOAD_ARTWORK_LABEL,
  downloadArtworkFeeCents,
} from "@/lib/shop/downloadArtwork";
import {
  DESIGNER_PRIORITY_LABEL,
  DESIGNER_SOURCE_FILES_LABEL,
  designerPriorityFeeCents,
  designerSourceFilesFeeCents,
} from "@/lib/shop/designerAddons";
import { SHIPPING_COUNTRIES } from "@/lib/shop/siteInfo";
import { BRAND_TEE_NAME, BUNDLE_LABEL } from "@/lib/shop/upsells";

type SessionCreateParams = NonNullable<
  Parameters<Stripe["checkout"]["sessions"]["create"]>[0]
>;
type LineItem = NonNullable<SessionCreateParams["line_items"]>[number];
type AllowedCountry = NonNullable<
  SessionCreateParams["shipping_address_collection"]
>["allowed_countries"][number];

const SHIPPING_COUNTRY_CODES: AllowedCountry[] = SHIPPING_COUNTRIES.map(
  (country) => country.code
);

function priceLine(name: string, unitAmount: number, quantity: number): LineItem {
  return {
    price_data: {
      currency: "usd",
      product_data: { name },
      unit_amount: unitAmount,
    },
    quantity,
  };
}

function toStripeLineItems(lines: PricedLine[]): LineItem[] {
  return lines.flatMap(({ product, order }) => {
    const lineKind = order.customization.lineKind;
    const label = [
      lineKind === "brand" ? BRAND_TEE_NAME : product.name,
      order.color,
      `Size ${order.size}`,
    ]
      .filter(Boolean)
      .join(" · ");
    const garmentName = [
      label,
      order.illustrationMode === "designer" ? "Designer illustration" : null,
      lineKind === "bundle" ? BUNDLE_LABEL : null,
    ]
      .filter(Boolean)
      .join(" · ");
    const thumbnail = order.customization.thumbnailUrl;
    const garment: LineItem = {
      price_data: {
        currency: "usd",
        product_data: {
          name: garmentName,
          ...(thumbnail?.startsWith("https://") && { images: [thumbnail] }),
        },
        unit_amount: order.price,
      },
      quantity: order.quantity,
    };

    const feeInput = [order];
    const extras: LineItem[] = [];
    const downloadFee = downloadArtworkFeeCents(feeInput);
    if (downloadFee > 0) {
      extras.push(priceLine(`${DOWNLOAD_ARTWORK_LABEL} · ${product.name}`, downloadFee, 1));
    }
    const sourceFilesFee = designerSourceFilesFeeCents(feeInput);
    if (sourceFilesFee > 0) {
      extras.push(
        priceLine(
          `${DESIGNER_SOURCE_FILES_LABEL} · ${product.name}`,
          sourceFilesFee / order.quantity,
          order.quantity
        )
      );
    }
    const priorityFee = designerPriorityFeeCents(feeInput);
    if (priorityFee > 0) {
      extras.push(
        priceLine(
          `${DESIGNER_PRIORITY_LABEL} · ${product.name}`,
          priorityFee / order.quantity,
          order.quantity
        )
      );
    }

    return [garment, ...extras];
  });
}

export const CHECKOUT_EXPIRY_MINUTES = 60;

export async function createCheckoutSession({
  orderId,
  lines,
  origin,
  expiresInMinutes,
  recovery = false,
}: {
  orderId: string;
  lines: PricedLine[];
  origin: string;
  expiresInMinutes?: number;
  recovery?: boolean;
}) {
  const stripe = getStripe();

  return stripe.checkout.sessions.create(
    {
      mode: "payment",
      line_items: toStripeLineItems(lines),
      allow_promotion_codes: true,
      client_reference_id: orderId,
      shipping_address_collection: { allowed_countries: SHIPPING_COUNTRY_CODES },
      success_url: `${origin}/order-confirmation?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/cart`,
      metadata: { orderId },
      ...(expiresInMinutes && {
        expires_at: Math.floor(Date.now() / 1000) + expiresInMinutes * 60,
      }),
      payment_intent_data: { metadata: { orderId } },
      ...(recovery && {
        after_expiration: { recovery: { enabled: true, allow_promotion_codes: true } },
      }),
    },
    { idempotencyKey: `checkout-${orderId}` }
  );
}
