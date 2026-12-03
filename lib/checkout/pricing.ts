import { printifyFetch, shopPath } from "@/lib/printify/client";
import {
  resolveExactVariantId,
  resolvePrintifyProductId,
} from "@/lib/printify/variants";
import { getProductById } from "@/lib/supabase/queries/products";
import type { PendingOrderItemInput } from "@/lib/supabase/queries/orders";
import { downloadArtworkFeeCents, isPrivateDownloadRef } from "@/lib/shop/downloadArtwork";
import {
  designerPriorityFeeCents,
  designerSourceFilesFeeCents,
} from "@/lib/shop/designerAddons";
import type { Product } from "@/types/product";
import type { OrderItemCustomization } from "@/types/order";

const MAX_CHECKOUT_ITEMS = 20;
const MAX_ITEM_QUANTITY = 20;

const MAX_TEXT_LENGTH = 1000;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface CheckoutItemInput {
  productId: string;
  size: string;
  color?: string;
  quantity: number;
  illustrationMode?: "ai" | "designer";
  artwork?: { front?: string; back?: string };
  addons?: {
    downloadArtwork?: boolean;
    includeSourceFiles?: boolean;
    designerPriority?: boolean;
  };
  downloads?: { full?: string; carOnly?: string };
  thumbnailUrl?: string;
  customersCornerOptIn?: boolean;
  designer?: {
    artworkSide?: "front" | "back";
    customerPhotoUrl?: string;
    customerNotes?: string;
    aiArtworkUrl?: string;
    backgroundUrl?: string;
    requestedText?: string;
    textPlacement?: "same" | "opposite";
    textCorner?: string;
    cornerImageUrl?: string;
    cornerImageLabel?: string;
  };
}

export interface PricedLine {
  product: Product;
  order: PendingOrderItemInput;
}

export class CheckoutValidationError extends Error {}

type PrintifyProductVariants = {
  variants: Array<{
    id: number;
    price: number;
    is_enabled: boolean;
    is_available: boolean;
  }>;
};

function fail(message: string): never {
  throw new CheckoutValidationError(message);
}

function storagePublicPrefix(): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return null;
  return `${base.replace(/\/$/, "")}/storage/v1/object/public/`;
}

function isOwnStorageUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const prefix = storagePublicPrefix();
  if (!prefix || !value.startsWith(prefix)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.pathname.includes("..");
  } catch {
    return false;
  }
}

function isSitePath(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.includes("..") &&
    value.length <= MAX_TEXT_LENGTH
  );
}

function optionalOwnUrl(value: unknown, field: string): string | undefined {
  if (value == null || value === "") return undefined;
  if (!isOwnStorageUrl(value)) fail(`Invalid ${field}`);
  return value;
}

function optionalDownloadRef(value: unknown): string | undefined {
  if (isPrivateDownloadRef(value)) return value;
  return optionalOwnUrl(value, "download");
}

function optionalImageRef(value: unknown): string | undefined {
  if (isOwnStorageUrl(value) || isSitePath(value)) return value;
  return undefined;
}

function optionalText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, MAX_TEXT_LENGTH) : undefined;
}

function side(value: unknown): "front" | "back" | undefined {
  return value === "front" || value === "back" ? value : undefined;
}

function compact<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined)
  ) as T;
}

async function loadVariantPrices(
  printifyProductId: string,
  cache: Map<string, Promise<PrintifyProductVariants>>
) {
  let pending = cache.get(printifyProductId);
  if (!pending) {
    pending = printifyFetch<PrintifyProductVariants>(
      shopPath(`/products/${printifyProductId}.json`)
    );
    cache.set(printifyProductId, pending);
  }
  return pending;
}

async function loadPurchasableProduct(
  productId: string,
  cache: Map<string, Promise<Product | null>>,
  allowNonPublic: boolean
): Promise<Product> {
  let pending = cache.get(productId);
  if (!pending) {
    pending = getProductById(productId).then(({ data }) => data);
    cache.set(productId, pending);
  }
  const product = await pending;
  if (
    !product ||
    !product.active ||
    (!allowNonPublic && product.visibility !== "public")
  ) {
    fail("A product in your cart is no longer available");
  }
  return product;
}

export async function priceCheckoutItems(
  rawItems: unknown,
  { allowNonPublic = false }: { allowNonPublic?: boolean } = {}
): Promise<PricedLine[]> {
  if (!Array.isArray(rawItems) || rawItems.length === 0) fail("Cart is empty");
  if (rawItems.length > MAX_CHECKOUT_ITEMS) {
    fail(`Too many items (max ${MAX_CHECKOUT_ITEMS})`);
  }

  const productCache = new Map<string, Promise<Product | null>>();
  const variantCache = new Map<string, Promise<PrintifyProductVariants>>();

  return Promise.all(
    (rawItems as CheckoutItemInput[]).map(async (item) => {
      if (!item || typeof item !== "object") fail("Invalid cart item");
      if (typeof item.productId !== "string" || !UUID_PATTERN.test(item.productId)) {
        fail("Invalid product");
      }
      if (typeof item.size !== "string" || !item.size.trim()) fail("Invalid size");
      if (
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > MAX_ITEM_QUANTITY
      ) {
        fail("Invalid quantity");
      }
      const color = typeof item.color === "string" ? item.color.trim() : "";
      const size = item.size.trim();

      const product = await loadPurchasableProduct(
        item.productId,
        productCache,
        allowNonPublic
      );

      const printifyProductId = resolvePrintifyProductId(
        product.printifyBlueprintId,
        color || undefined
      );
      const printifyVariantId = resolveExactVariantId(
        printifyProductId,
        size,
        color || undefined
      );
      if (!printifyVariantId) fail(`${product.name} is not available in that option`);

      const printifyProduct = await loadVariantPrices(printifyProductId, variantCache);
      const variant = printifyProduct.variants.find(
        (v) => v.id === printifyVariantId
      );
      if (!variant || !variant.is_enabled || !variant.is_available) {
        fail(`${product.name} is not available in that option`);
      }
      if (!Number.isInteger(variant.price) || variant.price <= 0) {
        fail(`${product.name} has no price`);
      }

      const isDesigner = item.illustrationMode === "designer";
      const addons = item.addons ?? {};
      const includeSourceFiles = isDesigner && addons.includeSourceFiles === true;
      const designerPriority = isDesigner && addons.designerPriority === true;

      let frontArtworkUrl: string | null = null;
      let backArtworkUrl: string | null = null;
      let downloadArtwork = false;
      const customization: OrderItemCustomization = {
        thumbnailUrl: optionalImageRef(item.thumbnailUrl),
      };

      if (isDesigner) {
        const designer = item.designer ?? {};
        const customerPhotoUrl = optionalOwnUrl(
          designer.customerPhotoUrl,
          "customer photo"
        );
        if (!customerPhotoUrl) fail("Designer items need a car photo");
        Object.assign(customization, {
          artworkSide: side(designer.artworkSide),
          customerPhotoUrl,
          customerNotes: optionalText(designer.customerNotes),
          aiArtworkUrl: optionalImageRef(designer.aiArtworkUrl),
          backgroundUrl: optionalImageRef(designer.backgroundUrl),
          requestedText: optionalText(designer.requestedText),
          textPlacement:
            designer.textPlacement === "same" || designer.textPlacement === "opposite"
              ? designer.textPlacement
              : undefined,
          textCorner: optionalText(designer.textCorner),
          cornerImageUrl: optionalImageRef(designer.cornerImageUrl),
          cornerImageLabel: optionalText(designer.cornerImageLabel),
        });
      } else {
        frontArtworkUrl = optionalOwnUrl(item.artwork?.front, "front artwork") ?? null;
        backArtworkUrl = optionalOwnUrl(item.artwork?.back, "back artwork") ?? null;
        if (!frontArtworkUrl && !backArtworkUrl) {
          fail("Customize your design before checking out");
        }
        if (product.type === "mug" && !frontArtworkUrl) {
          fail("Mug artwork must be on the front");
        }
        if (addons.downloadArtwork === true) {
          const downloads = {
            downloadFullUrl: optionalOwnUrl(item.downloads?.full, "download"),
            downloadCarOnlyUrl: optionalDownloadRef(item.downloads?.carOnly),
          };
          if (!downloads.downloadFullUrl && !downloads.downloadCarOnlyUrl) {
            fail("Digital download files are missing. Re-add the item to your cart.");
          }
          downloadArtwork = true;
          Object.assign(customization, downloads);
        }
      }

      const feeInput = [
        {
          quantity: item.quantity,
          downloadArtwork,
          includeSourceFiles,
          designerPriority,
        },
      ];
      const addonsTotal =
        downloadArtworkFeeCents(feeInput) +
        designerSourceFilesFeeCents(feeInput) +
        designerPriorityFeeCents(feeInput);

      return {
        product,
        order: {
          productId: product.id,
          quantity: item.quantity,
          size,
          color: color || null,
          price: variant.price,
          addonsTotal,
          printifyProductId,
          printifyVariantId,
          illustrationMode: isDesigner ? "designer" : "ai",
          frontArtworkUrl,
          backArtworkUrl,
          downloadArtwork,
          includeSourceFiles,
          designerPriority,
          customersCornerOptIn: item.customersCornerOptIn === true,
          customization: compact(customization),
        },
      } satisfies PricedLine;
    })
  );
}

export function orderTotal(lines: PricedLine[]): number {
  return lines.reduce(
    (sum, { order }) => sum + order.price * order.quantity + order.addonsTotal,
    0
  );
}
