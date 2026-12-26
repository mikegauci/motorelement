import { siteUrl } from "@/lib/email/layout";
import { productMetaDescription } from "@/lib/shop/productContent";
import { shippingCents } from "@/lib/shop/shipping";
import { isWallArt } from "@/lib/shop/wallArt";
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

function shippingBlocks(entry: CatalogEntry) {
  return shippingMethodsFor(entry.product.type).flatMap((method) => {
    const transit = method === "express" ? EXPRESS_TRANSIT_DAYS : STANDARD_TRANSIT_DAYS;
    return shippingCountriesFor(entry.product.type, method).map(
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

function itemsFor(entry: CatalogEntry): string[] {
  const { product, options, images } = entry;
  const category = GOOGLE_PRODUCT_CATEGORY[product.type];
  const description = productMetaDescription(product.name);
  const shipping = shippingBlocks(entry);
  const apparel = APPAREL_TYPES.has(product.type);
  return productVariants(product, options, images).map((variant) => {
    const gallery = productImageUrls(product, images, variant.color);
    const [image, ...additional] = variant.image ? [variant.image, ...gallery.filter((url) => url !== variant.image)] : gallery;
    const title = [product.name, variant.color, variant.size && feedSize(product.type, variant.size)]
      .filter(Boolean)
      .join(" - ");
    const fields = [
      tag("g:id", variant.sku),
      tag("g:item_group_id", product.slug),
      tag("g:title", title.slice(0, 150)),
      tag("g:description", description),
      tag("g:link", variant.url),
      ...(image ? [tag("g:image_link", image)] : []),
      ...additional.slice(0, MAX_ADDITIONAL_IMAGES).map((url) => tag("g:additional_image_link", url)),
      tag("g:availability", "in_stock"),
      tag("g:price", `${dollars(variant.price)} USD`),
      tag("g:brand", SITE_NAME),
      tag("g:condition", "new"),
      tag("g:identifier_exists", "no"),
      tag("g:google_product_category", category.id),
      tag("g:product_type", `Custom car gifts > ${PRODUCT_TYPE_LABEL[product.type]}`),
      ...(variant.color ? [tag("g:color", variant.color)] : []),
      ...(variant.size ? [tag("g:size", feedSize(product.type, variant.size))] : []),
      ...(apparel
        ? [tag("g:age_group", "adult"), tag("g:gender", "unisex"), tag("g:size_system", "US"), tag("g:size_type", "regular")]
        : []),
      tag("g:min_handling_time", STANDARD_HANDLING_DAYS.min),
      tag("g:max_handling_time", STANDARD_HANDLING_DAYS.max),
      ...shipping,
    ];
    return `<item>${fields.join("")}</item>`;
  });
}

export async function buildGoogleShoppingFeed(): Promise<string> {
  const catalog = await getSeoCatalog();
  const url = siteUrl();
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    "<channel>",
    tag("title", `${SITE_NAME} products`),
    tag("link", `${url}/`),
    tag("description", "Custom car T-shirts, hoodies, mugs, posters and canvas prints made from your own car photo."),
    ...catalog.flatMap(itemsFor),
    "</channel>",
    "</rss>",
    "",
  ].join("\n");
}
