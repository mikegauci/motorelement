import { createOrderCoupon } from "./checkoutCode";
import { getStripe, Stripe } from "./client";
import type { PricedLine } from "@/lib/checkout/pricing";
import {
  DOWNLOAD_ARTWORK_LABEL,
  downloadArtworkFeeCents,
} from "@/lib/shop/downloadArtwork";
import {
  DESIGNER_ILLUSTRATION_LABEL,
  DESIGNER_PRIORITY_LABEL,
  DESIGNER_SOURCE_FILES_LABEL,
  designerIllustrationFeeCents,
  designerPriorityFeeCents,
  designerSourceFilesFeeCents,
} from "@/lib/shop/designerAddons";
import { SHIPPING_COUNTRIES } from "@/lib/shop/siteInfo";
import { wallArtBlockedCountries } from "@/lib/shop/wallArt";
import { siteUrl } from "@/lib/email/layout";
import { orderItemName } from "@/lib/orders/itemName";
import { bundleLabel } from "@/lib/shop/upsells";
import { listingFeeLabel } from "@/lib/customersCorner/fees";
import { oppositeSideLabel } from "@/lib/shop/oppositeSide";
import {
  EXPRESS_SHIPPING_COUNTRY,
  shippingCents,
  shippingLabel,
  type ShippingCountry,
  type ShippingMethod,
} from "@/lib/shop/shipping";

type SessionCreateParams = NonNullable<
  Parameters<Stripe["checkout"]["sessions"]["create"]>[0]
>;
type LineItem = NonNullable<SessionCreateParams["line_items"]>[number];
type AllowedCountry = NonNullable<
  SessionCreateParams["shipping_address_collection"]
>["allowed_countries"][number];
type ShippingOption = NonNullable<SessionCreateParams["shipping_options"]>[number];

const SHIPPING_DELIVERY_ESTIMATES: Record<
  ShippingMethod,
  NonNullable<NonNullable<ShippingOption["shipping_rate_data"]>["delivery_estimate"]>
> = {
  standard: {
    minimum: { unit: "week", value: 1 },
    maximum: { unit: "week", value: 2 },
  },
  express: {
    minimum: { unit: "business_day", value: 3 },
    maximum: { unit: "business_day", value: 6 },
  },
};

function shippingOption(
  method: ShippingMethod,
  free = false,
  country?: ShippingCountry
): ShippingOption {
  return {
    shipping_rate_data: {
      type: "fixed_amount",
      display_name: free ? "Free " + shippingLabel(method).toLowerCase() : shippingLabel(method),
      fixed_amount: { amount: free ? 0 : shippingCents(method, country), currency: "usd" },
      delivery_estimate: SHIPPING_DELIVERY_ESTIMATES[method],
      metadata: { shippingMethod: method },
    },
  };
}

function shippingCountries(
  method: ShippingMethod,
  lines: PricedLine[],
  country?: ShippingCountry,
  offer?: { freeShipping?: boolean }
): AllowedCountry[] {
  if (country && !offer) return [country];
  if (method === "express") return [EXPRESS_SHIPPING_COUNTRY];
  const blocked = new Set(wallArtBlockedCountries(lines.map((line) => line.product.type)));
  return SHIPPING_COUNTRIES.map(({ code }) => code).filter(
    (code) =>
      !blocked.has(code) &&
      (offer?.freeShipping || shippingCents(method, code) === shippingCents(method, country))
  );
}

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
      orderItemName(order.customization, product.name),
      order.color,
      `Size ${order.size}`,
    ]
      .filter(Boolean)
      .join(" · ");
    const garmentName = [
      label,
      order.illustrationMode === "designer" ? "Designer illustration" : null,
      order.customization.oppositeSide
        ? oppositeSideLabel(order.customization.oppositeSide, order.customization.oppositeSideFee)
        : null,
      lineKind === "bundle" ? bundleLabel(order.customization.bundleDiscountPercent ?? 0) : null,
      order.customization.ownerLinkPercent ? `Design link · ${order.customization.ownerLinkPercent}% off` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    const { listing, thumbnailUrl } = order.customization;
    const thumbnail = listing && thumbnailUrl ? new URL(thumbnailUrl, siteUrl()).href : thumbnailUrl;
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
    const illustrationFee = designerIllustrationFeeCents(feeInput);
    if (illustrationFee > 0) {
      extras.push(
        priceLine(
          `${DESIGNER_ILLUSTRATION_LABEL} · ${product.name}`,
          illustrationFee / order.quantity,
          order.quantity
        )
      );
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

    const { listingFee } = order.customization;
    if (listingFee) extras.push(priceLine(listingFeeLabel(listingFee.types), listingFee.amount, 1));

    return [garment, ...extras];
  });
}

export const CHECKOUT_EXPIRY_MINUTES = 60;
export const GIFT_CARD_CHECKOUT_EXPIRY_MINUTES = 31;

interface GiftCardSession {
  offItems: number;
  shipping: number;
  label: string;
  email: string | null;
}

async function giftCardParams(
  orderId: string,
  shippingMethod: ShippingMethod,
  shippingCountry: ShippingCountry | undefined,
  giftCard: GiftCardSession
): Promise<Partial<SessionCreateParams>> {
  const option = shippingOption(shippingMethod, false, shippingCountry);
  const rate = option.shipping_rate_data;
  if (rate && giftCard.shipping !== shippingCents(shippingMethod, shippingCountry)) {
    rate.display_name = `${shippingLabel(shippingMethod)} (gift card applied)`;
    rate.fixed_amount = { amount: giftCard.shipping, currency: "usd" };
  }
  const coupon =
    giftCard.offItems > 0
      ? await createOrderCoupon({ orderId, amount: giftCard.offItems, name: giftCard.label })
      : null;
  return {
    adaptive_pricing: { enabled: false },
    shipping_options: [option],
    ...(coupon && { discounts: [{ coupon: coupon.id }] }),
    ...(giftCard.email && { customer_email: giftCard.email }),
  };
}

export async function createCheckoutSession({
  orderId,
  lines,
  shippingMethod,
  shippingCountry,
  origin,
  expiresInMinutes,
  recovery = false,
  promotionCodeId,
  analyticsId,
  car,
  buyer,
  customerEmail,
  codeEntry = true,
  offer,
  giftCard,
}: {
  orderId: string;
  lines: PricedLine[];
  shippingMethod: ShippingMethod;
  shippingCountry?: ShippingCountry;
  origin: string;
  expiresInMinutes?: number;
  recovery?: boolean;
  promotionCodeId?: string;
  analyticsId?: string | null;
  car?: string | null;
  buyer?: {id:string; email:string} | null;
  customerEmail?: string | null;
  codeEntry?: boolean;
  offer?: {email:string; cancelUrl:string; freeShipping?: boolean};
  giftCard?: GiftCardSession;
}) {
  const stripe = getStripe();
  const giftCardOverrides = giftCard && (await giftCardParams(orderId, shippingMethod, shippingCountry, giftCard));

  return stripe.checkout.sessions.create(
    {
      mode: "payment",
      line_items: toStripeLineItems(lines),
      ...(buyer && {
        customer_creation: "always" as const,
        customer_email: buyer.email,
        saved_payment_method_options: { payment_method_save: "enabled" as const },
      }),
      ...(customerEmail && { customer_email: customerEmail }),
      ...(offer ? { customer_email: offer.email } : promotionCodeId
        ? { discounts: [{ promotion_code: promotionCodeId }] }
        : giftCard || !codeEntry ? {} : { allow_promotion_codes: true }),
      client_reference_id: orderId,
      shipping_address_collection: { allowed_countries: shippingCountries(shippingMethod, lines, shippingCountry, offer) },
      shipping_options: [shippingOption(shippingMethod, offer?.freeShipping, shippingCountry)],
      success_url: `${origin}/order-confirmation?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: offer?.cancelUrl ?? `${origin}/cart`,
      metadata: { orderId, shippingMethod, ...(analyticsId && { analyticsId }), ...(car && { car }) },
      ...(expiresInMinutes && {
        expires_at: Math.floor(Date.now() / 1000) + expiresInMinutes * 60,
      }),
      payment_intent_data: { metadata: { orderId, ...(buyer && {offerBuyer:buyer.id}) } },
      ...(recovery && {
        after_expiration: {
          recovery: promotionCodeId || !codeEntry
            ? { enabled: true }
            : { enabled: true, allow_promotion_codes: true },
        },
      }),
      ...giftCardOverrides,
    },
    {
      idempotencyKey: promotionCodeId
        ? `checkout-${orderId}-${promotionCodeId}`
        : `checkout-${orderId}`,
    }
  );
}
