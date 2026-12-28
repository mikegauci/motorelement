import { createHash } from "node:crypto";
import { carName } from "@/lib/customersCorner/brands";
import { shoppingListings, type CornerListing } from "@/lib/customersCorner/listings";
import {
  isApparel,
  isLandscapeSize,
  listingPath,
  PAGE_IMAGE_WIDTH,
  previewPath,
  type PreviewOptions,
} from "@/lib/customersCorner/path";
import { cornerProducts } from "@/lib/customersCorner/products";
import { cornerPromoted } from "@/lib/customersCorner/settings";
import { siteUrl } from "@/lib/email/layout";
import { productMetaDescription } from "@/lib/shop/productContent";
import { shippingCents } from "@/lib/shop/shipping";
import { VARIANT_COLOR_PARAM, VARIANT_SIZE_PARAM } from "@/lib/shop/variantParams";
import { isWallArt } from "@/lib/shop/wallArt";
import type { ProductType } from "@/types/product";
import { getSeoCatalog, type CatalogEntry } from "./catalog";
import { GOOGLE_PRODUCT_CATEGORY, PRODUCT_TYPE_LABEL, dollars, productImageUrls, productVariants } from "./productData";
import {
  EXPRESS_TRANSIT_DAYS,
  SITE_NAME,
  STANDARD_HANDLING_DAYS,
  STANDARD_TRANSIT_DAYS,
  shippingCountriesFor,
  shippingMethodsFor,
} from "./structuredData";

const APPAREL_TYPES = new Set(["t-shirt", "hoodie"]);
const MAX_ADDITIONAL_IMAGES = 10;

function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function tag(name: string, value: string | number) {
  return `<${name}>${escapeXml(String(value))}</${name}>`;
}

function feedSize(type: string, size: string) {
  return isWallArt(type) ? `${size.replace(/×/g, "x")} in` : size;
}

function shippingBlocks(type: ProductType) {
  return shippingMethodsFor(type).flatMap((method) => {
    const transit = method === "express" ? EXPRESS_TRANSIT_DAYS : STANDARD_TRANSIT_DAYS;
    return shippingCountriesFor(type, method).map(
      (country) =>
        `<g:shipping>${[
          tag("g:country", country),
          tag("g:service", method === "express" ? "Express" : "Standard"),
          tag("g:price", `${dollars(shippingCents(method, country))} USD`),
          tag("g:min_transit_time", transit.min),
          tag("g:max_transit_time", transit.max),
        ].join("")}</g:shipping>`
    );
  });
}

interface FeedItem {
  id: string;
  groupId: string;
  type: ProductType;
  title: string;
  description: string;
  url: string;
  images: string[];
  price: number;
  color: string | null;
  size: string | null;
}

function feedItem(item: FeedItem, shipping: string[]): string {
  const { type, color, size } = item;
  const [image, ...additional] = item.images;
  const title = [item.title, color, size && feedSize(type, size)].filter(Boolean).join(" - ");
  const fields = [
    tag("g:id", item.id),
    tag("g:item_group_id", item.groupId),
    tag("g:title", title.slice(0, 150)),
    tag("g:description", item.description),
    tag("g:link", item.url),
    ...(image ? [tag("g:image_link", image)] : []),
    ...additional.slice(0, MAX_ADDITIONAL_IMAGES).map((url) => tag("g:additional_image_link", url)),
    tag("g:availability", "in_stock"),
    tag("g:price", `${dollars(item.price)} USD`),
    tag("g:brand", SITE_NAME),
    tag("g:condition", "new"),
    tag("g:identifier_exists", "no"),
    tag("g:google_product_category", GOOGLE_PRODUCT_CATEGORY[type].id),
    tag("g:product_type", `Custom car gifts > ${PRODUCT_TYPE_LABEL[type]}`),
    ...(color ? [tag("g:color", color)] : []),
    ...(size ? [tag("g:size", feedSize(type, size))] : []),
    ...(APPAREL_TYPES.has(type)
      ? [tag("g:age_group", "adult"), tag("g:gender", "unisex"), tag("g:size_system", "US"), tag("g:size_type", "regular")]
      : []),
    tag("g:min_handling_time", STANDARD_HANDLING_DAYS.min),
    tag("g:max_handling_time", STANDARD_HANDLING_DAYS.max),
    ...shipping,
  ];
  return `<item>${fields.join("")}</item>`;
}

function itemsFor({ product, options, images }: CatalogEntry): string[] {
  const description = productMetaDescription(product.name);
  const shipping = shippingBlocks(product.type);
  return productVariants(product, options, images).map((variant) => {
    const gallery = productImageUrls(product, images, variant.color);
    return feedItem(
      {
        id: variant.sku,
        groupId: product.slug,
        type: product.type,
        title: product.name,
        description,
        url: variant.url,
        images: variant.image ? [variant.image, ...gallery.filter((url) => url !== variant.image)] : gallery,
        price: variant.price,
        color: variant.color,
        size: variant.size,
      },
      shipping
    );
  });
}

function cornerVariantId(listingId: string, ...option: string[]) {
  return `cc-${createHash("sha256").update([listingId, ...option].join("|")).digest("hex").slice(0, 32)}`;
}

const fitsDesign = (listing: CornerListing, size: string) => {
  const [width, height] = size.split("×").map(Number);
  return width === height || isLandscapeSize(size) === listing.landscape;
};

async function cornerItemsFor(listing: CornerListing): Promise<string[]> {
  const name = carName(listing);
  const image = (options: PreviewOptions) => `${siteUrl()}${previewPath(listing.slug, options, PAGE_IMAGE_WIDTH)}`;
  return (await cornerProducts(listing)).flatMap(({ type, label, variants }) => {
    const shipping = shippingBlocks(type);
    const otherSide = listing.main_side === "front" ? "back" : "front";
    const sides = isApparel(type) && listing.two_sided ? [listing.main_side, otherSide] as const : [listing.main_side];
    return variants
      .filter(({ size }) => isApparel(type) || fitsDesign(listing, size))
      .map(({ color, size, price }) => {
        const query = new URLSearchParams({ product: type, [VARIANT_COLOR_PARAM]: color, [VARIANT_SIZE_PARAM]: size });
        return feedItem(
          {
            id: cornerVariantId(listing.id, type, color, size),
            groupId: `${listing.id.replaceAll("-", "")}-${type}`,
            type,
            title: `${name} ${label}`,
            description: `${name} artwork made from a customer's own car, printed to order.`,
            url: `${siteUrl()}${listingPath(listing)}?${query}`,
            images: sides.map((side) => image({ type, color, side, size: isApparel(type) ? null : size })),
            price,
            color,
            size,
          },
          shipping
        );
      });
  });
}

async function cornerItems(): Promise<string[]> {
  if (!(await cornerPromoted())) return [];
  const listings = await shoppingListings();
  return (await Promise.all(listings.map(cornerItemsFor))).flat();
}

export async function buildGoogleShoppingFeed(): Promise<string> {
  const [catalog, corner] = await Promise.all([getSeoCatalog(), cornerItems()]);
  const url = siteUrl();
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    "<channel>",
    tag("title", `${SITE_NAME} products`),
    tag("link", `${url}/`),
    tag("description", "Custom car T-shirts, hoodies, mugs, posters and canvas prints made from your own car photo."),
    ...catalog.flatMap(itemsFor),
    ...corner,
    "</channel>",
    "</rss>",
    "",
  ].join("\n");
}
