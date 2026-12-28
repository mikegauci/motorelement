import type { Order } from "@/types/order";
import type { UpsellProduct } from "@/types/upsell";
import { wallArtBlockedCountries } from "@/lib/shop/wallArt";
import { shippingCents, toShippingCountry } from "@/lib/shop/shipping";
import { discountedPrice, type PostPurchaseOffer } from "./settings";

export type Stage = NonNullable<Order["offerStage"]>;
export type OfferTerms = { percent: number; freeShipping: boolean; expiryHours: number };
export type IssuedOfferTerms = Partial<Record<Stage, OfferTerms>>;

const LEGACY_TERMS: Record<Stage, OfferTerms> = {
  confirmation: { percent: 15, freeShipping: false, expiryHours: 48 },
  artwork: { percent: 20, freeShipping: false, expiryHours: 48 },
};

export const termsFrom = ({ percent, freeShipping, expiryHours }: PostPurchaseOffer): OfferTerms => ({
  percent,
  freeShipping,
  expiryHours,
});

export function issueTerms(
  current: IssuedOfferTerms | null | undefined,
  stage: Stage,
  offer: PostPurchaseOffer,
): IssuedOfferTerms {
  const base = current ?? (stage === "artwork" ? { confirmation: LEGACY_TERMS.confirmation } : {});
  if (base[stage] || !offer.enabled) return base;
  return { ...base, [stage]: termsFrom(offer) };
}

export function termsFor(order: Pick<Order, "offerTerms">, stage: Stage): OfferTerms | null {
  if (order.offerTerms == null) return LEGACY_TERMS[stage];
  return order.offerTerms[stage] ?? null;
}

export const offerPrice = (price: number, terms: OfferTerms) => discountedPrice(price, terms.percent);
export const offerShipping = (terms: OfferTerms, country?: string | null) =>
  terms.freeShipping ? 0 : shippingCents("standard", toShippingCountry(country) ?? undefined);
const priority: Record<string, string[]> = {
  "t-shirt": ["mug", "poster"],
  hoodie: ["t-shirt", "mug"],
  poster: ["mug", "t-shirt"],
  canvas: ["t-shirt", "mug"],
  mug: ["poster", "t-shirt"],
};

export function recommendations(
  products: UpsellProduct[],
  purchased: string[],
  source: string,
  country: string,
  productIds: string[] | null = null,
) {
  const blocked = (type: string) =>
    purchased.includes(type) || wallArtBlockedCountries([type]).includes(country);
  if (productIds) {
    return productIds
      .flatMap((id) => {
        const product = products.find((p) => p.id === id && p.variants.length);
        return product && !blocked(product.type) ? [product] : [];
      })
      .slice(0, 2);
  }
  const types = new Set([...(priority[source] ?? []), ...Object.keys(priority)]);
  return Array.from(types)
    .flatMap((type) => {
      if (blocked(type)) return [];
      const product = products.find((p) => p.type === type && p.variants.length);
      return product ? [product] : [];
    })
    .slice(0, 2);
}

export function offerSource(order: Order, stage: Stage, now = Date.now()) {
  if (
    order.channel !== "web" ||
    order.offerParentId ||
    !order.paidAt ||
    order.amountRefunded ||
    !order.customerEmail ||
    !order.shippingAddress ||
    !["paid", "awaiting_artwork", "in_production", "shipped", "delivered"].includes(order.status)
  )
    return null;
  if (stage === "artwork" && order.status === "awaiting_artwork") return null;
  const terms = termsFor(order, stage);
  if (!terms) return null;
  const items = (order.items ?? []).filter(
    (i) => !i.customization?.lineKind && !i.customization?.listing && !i.customization?.dropBackgroundUrl,
  );
  items.sort((a, b) => a.id.localeCompare(b.id));
  for (const item of items) {
    const designer = item.illustrationMode === "designer";
    if (designer !== (stage === "artwork")) continue;
    const start = designer ? item.artworkApprovedAt : order.paidAt;
    if (!start) continue;
    const expires = Date.parse(start) + terms.expiryHours * 3600000;
    const url =
      item.customization?.artworkSide === "back" || item.customization?.oppositeSide === "front"
        ? (item.backArtworkUrl ?? item.frontArtworkUrl)
        : (item.frontArtworkUrl ?? item.backArtworkUrl);
    if (url && expires > now) return { item, url, expires, terms };
  }
  return null;
}
