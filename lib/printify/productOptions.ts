import { printifyFetch, shopPath } from "@/lib/printify/client";
import { getLinkedPrintifyProductIds } from "@/lib/printify/variants";
import type {
  ProductColorOption,
  ProductImageSet,
  ProductOptions,
  ProductSizeOption,
  ProductVariantOption,
} from "@/types/productOptions";

interface PrintifyVariant {
  id: number;
  title: string;
  price: number;
  is_enabled: boolean;
  is_available: boolean;
  options: number[];
}

interface PrintifyOptionValue {
  id: number;
  title: string;
  colors?: string[];
}

interface PrintifyOption {
  name: string;
  type: string;
  values: PrintifyOptionValue[];
}

interface PrintifyImage {
  src: string;
  variant_ids: number[];
  position: string;
  is_default: boolean;
}

interface PrintifyProduct {
  id: string;
  title: string;
  description: string;
  images: PrintifyImage[];
  variants: PrintifyVariant[];
  options: PrintifyOption[];
}

const PRODUCT_OPTIONS_REVALIDATE_SECONDS = 3600;

function productOptionsTag(printifyProductId: string) {
  return `printify-product:${printifyProductId}`;
}

const COLORLESS_IMAGE_KEY = 0;

const MUG_SYNTHETIC_COLORS: ProductColorOption[] = [
  { id: 1, title: "White", hex: "#ffffff" },
  { id: 2, title: "Black", hex: "#000000" },
];

function isSizesOption(option: PrintifyOption) {
  const n = option.name.toLowerCase();
  return option.type === "size" || n === "sizes" || n === "size";
}

function isColorsOption(option: PrintifyOption) {
  const n = option.name.toLowerCase();
  return option.type === "color" || n === "colors" || n === "color";
}

function ensureBucket(map: Record<number, ProductImageSet>, key: number) {
  if (!map[key]) map[key] = { front: null, back: null, other: [] };
  return map[key];
}

function assignImage(bucket: ProductImageSet, img: PrintifyImage) {
  if (img.position === "front" && !bucket.front) {
    bucket.front = img.src;
  } else if (img.position === "back" && !bucket.back) {
    bucket.back = img.src;
  } else if (img.position === "other" && bucket.other.length < 4) {
    bucket.other.push(img.src);
  }
}

function normalizePrintifyProduct(product: PrintifyProduct): ProductOptions {
  const colorsOption = product.options.find(isColorsOption);
  const sizesOption = product.options.find(isSizesOption);

  const colorValueIds = new Set((colorsOption?.values ?? []).map((v) => v.id));
  const sizeValueIds = new Set((sizesOption?.values ?? []).map((v) => v.id));

  const colors = (colorsOption?.values ?? []).map((v) => ({
    id: v.id,
    title: v.title,
    hex: v.colors?.[0] ?? "#888888",
  }));

  const sizes = (sizesOption?.values ?? []).map((v) => ({
    id: v.id,
    title: v.title,
  }));

  const enabledVariants = product.variants
    .filter((v) => v.is_enabled && v.is_available)
    .map((v) => {
      let colorId = 0;
      let sizeId = 0;
      for (const optId of v.options) {
        if (colorValueIds.has(optId)) colorId = optId;
        else if (sizeValueIds.has(optId)) sizeId = optId;
      }
      return { id: v.id, title: v.title, price: v.price, colorId, sizeId };
    });

  const enabledColorIds = new Set(enabledVariants.map((v) => v.colorId));
  const enabledSizeIds = new Set(enabledVariants.map((v) => v.sizeId));

  const activeColors = colors.filter((c) => enabledColorIds.has(c.id));
  const activeSizes = sizes.filter((s) => enabledSizeIds.has(s.id));
  const hasColors = activeColors.length > 0;

  const images: Record<number, ProductImageSet> = {};
  if (hasColors) {
    for (const color of activeColors) ensureBucket(images, color.id);
  } else {
    ensureBucket(images, COLORLESS_IMAGE_KEY);
  }

  for (const img of product.images) {
    const matchedVariant = enabledVariants.find((v) => img.variant_ids.includes(v.id));
    if (!matchedVariant) continue;
    const bucket = images[hasColors ? matchedVariant.colorId : COLORLESS_IMAGE_KEY];
    if (bucket) assignImage(bucket, img);
  }

  return {
    id: product.id,
    title: product.title,
    description: product.description,
    colors: activeColors,
    sizes: activeSizes,
    variants: enabledVariants,
    images,
  };
}

function sizeKey(title: string) {
  return title.toLowerCase().replace(/\s+/g, "");
}

function mergeMugOptions(products: ProductOptions[]): ProductOptions {
  const primary = products[0];
  const sizesByTitle = new Map<string, ProductSizeOption>();
  for (const product of products) {
    for (const size of product.sizes) {
      if (!sizesByTitle.has(sizeKey(size.title))) sizesByTitle.set(sizeKey(size.title), size);
    }
  }
  const sizes = Array.from(sizesByTitle.values());
  const sizeIdByTitle = new Map(sizes.map((s) => [sizeKey(s.title), s.id]));

  const variants: ProductVariantOption[] = [];
  products.forEach((product, index) => {
    const colorId = MUG_SYNTHETIC_COLORS[index === 0 ? 0 : 1].id;
    for (const variant of product.variants) {
      const title = product.sizes.find((s) => s.id === variant.sizeId)?.title;
      if (!title) continue;
      const sizeId = sizeIdByTitle.get(sizeKey(title));
      if (sizeId == null) continue;
      variants.push({ id: variant.id, title: variant.title, price: variant.price, sizeId, colorId });
    }
  });

  return {
    ...primary,
    colors: MUG_SYNTHETIC_COLORS,
    sizes,
    variants,
  };
}

async function fetchPrintifyProductOptions(printifyProductId: string) {
  const product = await printifyFetch<PrintifyProduct>(
    shopPath(`/products/${printifyProductId}.json`),
    {
      next: {
        revalidate: PRODUCT_OPTIONS_REVALIDATE_SECONDS,
        tags: [productOptionsTag(printifyProductId)],
      },
    }
  );
  return normalizePrintifyProduct(product);
}

async function loadProductOptions(
  printifyProductId: string,
  isMug: boolean
): Promise<ProductOptions> {
  const ids = isMug ? getLinkedPrintifyProductIds(printifyProductId) : [printifyProductId];
  const products = await Promise.all(ids.map(fetchPrintifyProductOptions));
  return isMug && products.length > 1 ? mergeMugOptions(products) : products[0];
}

export async function getProductOptions(
  printifyProductId: string,
  isMug: boolean
): Promise<ProductOptions | null> {
  try {
    return await loadProductOptions(printifyProductId, isMug);
  } catch (err) {
    console.error(
      "[product-options] Printify load failed:",
      err instanceof Error ? err.message : err
    );
    return null;
  }
}
