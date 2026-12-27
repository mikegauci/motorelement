import type { PrintSide } from "@/lib/shop/oppositeSide";
import type { ProductType } from "@/types/product";

export const CORNER_PATH = "/customers-corner";
export const CORNER_ADMIN_PATH = "/admin/customers-corner/listings";

export const LISTING_TYPES = ["apparel", "poster", "canvas"] as const;
export type ListingType = (typeof LISTING_TYPES)[number];

export const LISTING_TYPE_LABELS: Record<ListingType, string> = {
  apparel: "T-shirt and hoodie",
  poster: "Poster",
  canvas: "Canvas",
};

const CORNER_PRODUCTS = ["t-shirt", "hoodie", "poster", "canvas"] as const;
export type CornerProduct = (typeof CORNER_PRODUCTS)[number];

export const CORNER_PRODUCT_LABELS: Record<CornerProduct, string> = {
  "t-shirt": "T-Shirt",
  hoodie: "Hoodie",
  poster: "Poster",
  canvas: "Canvas",
};

export const CARD_IMAGE_WIDTH = 600;
export const PAGE_IMAGE_WIDTH = 1200;

export function isApparel(type: ProductType) {
  return type === "t-shirt" || type === "hoodie";
}

export function productsFor(types: readonly ListingType[]): CornerProduct[] {
  return CORNER_PRODUCTS.filter((type) => types.includes(isApparel(type) ? "apparel" : (type as ListingType)));
}

export function brandPath(brand: string) {
  return `${CORNER_PATH}/${brand}`;
}

export function listingPath({ brand, slug }: { brand: string; slug: string }) {
  return `${brandPath(brand)}/${slug}`;
}

export interface PreviewOptions {
  type: CornerProduct;
  color: string;
  side: PrintSide;
  size: string | null;
}

const PREVIEW_FILE = /^(t-shirt|hoodie|poster|canvas)_([a-z0-9]+(?:-[a-z0-9]+)*)_(front|back|\d{1,2}x\d{1,2})\.jpg$/;

export function previewPath(slug: string, { type, color, side, size }: PreviewOptions, width: number) {
  const view = isApparel(type) ? side : (size ?? "").replace("×", "x");
  const file = `${type}_${color.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")}_${view}.jpg`;
  return `${CORNER_PATH}/images/${slug}/${file}${width === PAGE_IMAGE_WIDTH ? "" : `?w=${width}`}`;
}

export function parsePreviewFile(file: string): PreviewOptions | null {
  const match = PREVIEW_FILE.exec(file);
  if (!match) return null;
  const [, type, color, view] = match as unknown as [string, CornerProduct, string, string];
  const isSide = view === "front" || view === "back";
  if (isApparel(type) !== isSide) return null;
  return {
    type,
    color: color.replaceAll("-", " "),
    side: isSide ? view : "front",
    size: isSide ? null : view.replace("x", "×"),
  };
}

const COVER_SIZES: Record<ListingType, [portrait: string | null, landscape: string | null]> = {
  apparel: [null, null],
  poster: ["12×18", "18×12"],
  canvas: ["12×16", "16×12"],
};

const COVER_COLORS = ["black", "white", "navy", "sport grey", "dark heather"];

export function coverPreview(
  listing: { product_types: ListingType[]; color: string | null; main_side: PrintSide; landscape: boolean },
  type: CornerProduct = productsFor(listing.product_types)[0]
): PreviewOptions {
  const wanted = listing.color?.trim().toLowerCase() ?? "";
  const colors = isApparel(type) ? COVER_COLORS : COVER_COLORS.slice(0, 2);
  return {
    type,
    color: colors.includes(wanted) ? wanted : "black",
    side: listing.main_side,
    size: COVER_SIZES[isApparel(type) ? "apparel" : (type as ListingType)][Number(listing.landscape)],
  };
}

export function isLandscapeSize(size: string) {
  const [width, height] = size.split("×").map(Number);
  return width > height;
}

export function pageNumber(value: string | string[] | undefined) {
  const page = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(page) && page > 0 && page <= 1000 ? page : 1;
}
