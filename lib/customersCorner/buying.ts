import { getProductById } from "@/lib/supabase/queries/products";
import { otherSide, type PrintSide } from "@/lib/shop/oppositeSide";
import { isWallArt, isWallArtSize } from "@/lib/shop/wallArt";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { ListedDesign } from "@/types/order";
import type { Product, ProductVariant } from "@/types/product";
import { carName } from "./brands";
import { CORNER_PRODUCT_LABELS, isApparel, previewPath, productsFor, PAGE_IMAGE_WIDTH, type CornerProduct, type ListingType } from "./path";
import { listedPriceCents } from "./price";
import { cornerAccess } from "./settings";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export class ListingUnavailableError extends Error {}

export interface BuyableListing {
  id: string;
  customerId: string | null;
  slug: string;
  carName: string;
  types: CornerProduct[];
  twoSided: boolean;
  source: ListedDesign["source"];
}

function unavailable(name = "A Customer's Corner design in your cart"): never {
  throw new ListingUnavailableError(`${name} is no longer for sale. Remove it from your cart to continue.`);
}

export async function buyableListing(slug: unknown): Promise<BuyableListing> {
  if (typeof slug !== "string" || slug.length > 120 || !SLUG.test(slug)) unavailable();
  if ((await cornerAccess()) === "closed") unavailable();
  const db = requireServiceClient();
  const { data: listing, error } = await db
    .from("customers_corner_listings")
    .select("id,customer_id,slug,brand,model,year,product_types,main_side,two_sided,status,order_item_id")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`Listed design: ${error.message}`);
  if (!listing) unavailable();
  const name = carName(listing);
  if (listing.status !== "live") unavailable(`The ${name} design`);

  const { data: item, error: itemError } = await db
    .from("order_items")
    .select("product_id,front_artwork_url,back_artwork_url")
    .eq("id", listing.order_item_id)
    .single();
  if (itemError) throw new Error(`Listed design item: ${itemError.message}`);
  const { data: product, error: productError } = await getProductById(item.product_id);
  if (!product) throw new Error(`Listed design product: ${productError}`);
  const files = { front: item.front_artwork_url, back: item.back_artwork_url };
  const mainSide = listing.main_side as PrintSide;
  const sides = listing.two_sided ? [mainSide, otherSide(mainSide)] : [mainSide];
  if (sides.some((side) => !files[side])) throw new Error(`Listed design ${listing.id} has no print file`);

  return {
    id: listing.id,
    customerId: listing.customer_id,
    slug: listing.slug,
    carName: name,
    types: productsFor(listing.product_types as ListingType[]),
    twoSided: listing.two_sided,
    source: { type: product.type, mainSide, ...Object.fromEntries(sides.map((side) => [side, files[side]!])) },
  };
}

export function listedLine(listing: BuyableListing, product: Product, variant: ProductVariant, isDrop: boolean) {
  const type = listing.types.find((candidate) => candidate === product.type);
  if (!type || isDrop || !variant.color || (isWallArt(type) && !isWallArtSize(type, variant.size))) {
    throw new ListingUnavailableError(`The ${listing.carName} design is not available on that product`);
  }
  const side = isApparel(type) && isApparel(listing.source.type) ? listing.source.mainSide : "front";
  return {
    design: { id: listing.id, customerId: listing.customerId },
    price: listedPriceCents(variant.price, type, listing.twoSided),
    customization: {
      artworkSide: side,
      thumbnailUrl: previewPath(listing.slug, { type, color: variant.color, side, size: variant.size }, PAGE_IMAGE_WIDTH),
      listing: {
        id: listing.id,
        slug: listing.slug,
        name: `${listing.carName} ${CORNER_PRODUCT_LABELS[type]}`,
        source: listing.source,
      },
    },
  };
}
