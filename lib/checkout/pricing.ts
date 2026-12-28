import { randomUUID } from "node:crypto";
import { buyableListing, listedLine, ListingUnavailableError, type BuyableListing } from "@/lib/customersCorner/buying";
import { listingDetailsSchema, type ListingDetails } from "@/lib/customersCorner/details";
import { combineListingFees } from "@/lib/customersCorner/fees";
import { cornerAccess } from "@/lib/customersCorner/settings";
import { artworkObject } from "@/lib/downloads/artwork";
import { darkHeatherVariants } from "@/lib/printify/brandTee";
import { getOfferSettings } from "@/lib/offers/settingsServer";
import { bundleAllows, discountedPrice, effectivePercent, type CartOfferSettings } from "@/lib/offers/settings";
import { siteUrl } from "@/lib/email/layout";
import { getProductById } from "@/lib/supabase/queries/products";
import { findCheckoutVariant, isPurchasable } from "@/lib/supabase/queries/catalog";
import type { PendingOrderItemInput } from "@/lib/supabase/queries/orders";
import { downloadArtworkFeeCents, isPrivateDownloadRef } from "@/lib/shop/downloadArtwork";
import {
  designerIllustrationFeeCents,
  designerPriorityFeeCents,
  designerSourceFilesFeeCents,
} from "@/lib/shop/designerAddons";
import type { Product } from "@/types/product";
import type { OrderItemCustomization } from "@/types/order";
import { isCornerPhotoRef } from "@/lib/shop/customersCorner";
import { isFrontOnlyProduct } from "@/lib/shop/wallArt";
import {
  OPPOSITE_SIDE_PRICE_CENTS,
  designerOppositeSide,
  oppositeSideEligible,
  otherSide,
  type PrintSide,
} from "@/lib/shop/oppositeSide";
import type { DesignerLayout, DesignerSecondCar, DesignerSide } from "@/lib/shop/designerLayout";
import { carImageExists } from "@/lib/supabase/queries/generations";
import { getDropStock, getDropsByProductIds } from "@/lib/supabase/queries/drops";
import { dropPhase } from "@/lib/drops/phase";
import type { ProductDrop } from "@/types/drop";
import {
  BRAND_TEE_LIST_PRICE_CENTS,
  BRAND_TEE_PRODUCT_SLUG,
  BRAND_TEE_SIZES,
  brandTeeColor,
  brandTeePrintPath,
  lineKindOf,
} from "@/lib/shop/upsells";

const MAX_CHECKOUT_ITEMS = 20;
const MAX_ITEM_QUANTITY = 20;

const MAX_TEXT_LENGTH = 1000;
const MAX_DESIGNER_TEXTS = 20;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface CheckoutItemInput {
  productId: string;
  listing?: string;
  teeDesign?: string;
  teePosition?: string;
  kind?: string;
  bundleSourceRef?: string;
  size: string;
  color?: string;
  quantity: number;
  illustrationMode?: "ai" | "designer";
  artworkSide?: "front" | "back";
  artwork?: { front?: string; back?: string };
  addons?: {
    downloadArtwork?: boolean;
    includeSourceFiles?: boolean;
    designerPriority?: boolean;
  };
  downloads?: { full?: string; carOnly?: string; secondCar?: string };
  thumbnailUrl?: string;
  customersCornerOptIn?: boolean;
  generatedCarImageId?: string;
  cornerListing?: unknown;
  corner?: { photoRef?: string; mockupUrl?: string };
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
    cornerImageSide?: "front" | "back";
    designerLayout?: unknown;
  };
}

export interface PricedLine {
  product: Product;
  order: PendingOrderItemInput;
  drop?: ProductDrop;
  cornerListing?: ListingDetails;
  design?: { id: string; customerId: string | null };
}

interface DraftLine extends PricedLine {
  designKey?: string;
  bundleSourceRef?: string;
}

export class CheckoutValidationError extends Error {}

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
  if (artworkObject(value)) return true;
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

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function designerSide(value: unknown): DesignerSide | undefined {
  if (!value) return undefined;
  const input = record(value);
  const texts = (Array.isArray(input.texts) ? input.texts : [])
    .slice(0, MAX_DESIGNER_TEXTS)
    .map((entry) => {
      const item = record(entry);
      return compact({
        text: optionalText(item.text) ?? "",
        style: optionalText(item.style),
        color: optionalText(item.color),
        corner: optionalText(item.corner),
      });
    })
    .filter((item) => item.text);
  const logoInput = input.logo ? record(input.logo) : null;
  const logoUrl = logoInput ? optionalImageRef(logoInput.url) : undefined;
  if (logoInput && !logoUrl) fail("Your logo is missing. Re-add the item to your cart.");
  const logo = logoInput
    ? compact({
        url: logoUrl,
        label: optionalText(logoInput.label),
        corner: optionalText(logoInput.corner),
      })
    : undefined;
  const previewUrl = optionalImageRef(input.previewUrl);
  if (!texts.length && !logo && !previewUrl) return undefined;
  return compact({ previewUrl, texts: texts.length ? texts : undefined, logo });
}

function designerLayout(value: unknown, productType: string): DesignerLayout | undefined {
  if (!value) return undefined;
  const input = record(value);
  let secondCar: DesignerSecondCar | undefined;
  if (input.secondCar && oppositeSideEligible(productType)) {
    const second = record(input.secondCar);
    const sameCar = second.sameCar === true;
    const photoUrl = sameCar ? undefined : optionalOwnUrl(second.photoUrl, "second photo");
    if (!sameCar && !photoUrl) fail("Add a photo of your second car");
    secondCar = compact({
      photoUrl,
      notes: optionalText(second.notes),
      aiArtworkUrl: optionalImageRef(second.aiArtworkUrl),
      sameCar: sameCar || undefined,
      smallCar: second.smallCar === "second" ? ("second" as const) : ("first" as const),
    });
  }
  return compact({ front: designerSide(input.front), back: designerSide(input.back), secondCar });
}

function compact<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined)
  ) as T;
}

async function wantedListing(item: CheckoutItemInput, isDesigner: boolean) {
  if (!item.cornerListing || item.kind === "bundle") return {};
  if ((await cornerAccess()) === "closed") {
    fail("Customer's Corner isn't taking new designs right now. Remove the listing from your cart to check out.");
  }
  const input = record(item.cornerListing);
  if (input.agreed !== true) fail("Confirm that the photo is yours before listing your design.");
  const details = listingDetailsSchema.safeParse(input);
  if (!details.success) {
    fail(`Your Customer's Corner details need a change: ${details.error.issues[0].message}.`);
  }
  const { front, back } = item.artwork ?? {};
  const artwork = item.artworkSide === "back" ? back ?? front : front ?? back;
  const designKey = isDesigner ? item.designer?.customerPhotoUrl : item.generatedCarImageId || artwork;
  return { cornerListing: details.data, designKey };
}

function applyListingFees(lines: DraftLine[]): DraftLine[] {
  const fees = combineListingFees(lines, ({ cornerListing, designKey }) =>
    cornerListing && designKey ? { design: designKey, types: cornerListing.product_types } : null
  );
  return lines.map((priced) => {
    const { cornerListing, ...line } = priced;
    delete line.designKey;
    const fee = fees.get(priced);
    if (!fee || !cornerListing) return line;
    return {
      ...line,
      cornerListing: { ...cornerListing, product_types: fee.types },
      order: {
        ...line.order,
        id: randomUUID(),
        addonsTotal: line.order.addonsTotal + fee.amount,
        customization: { ...line.order.customization, listingFee: fee },
      },
    };
  });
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
  const requestedIds = Array.from(
    new Set(
      (rawItems as CheckoutItemInput[])
        .map((item) => item?.productId)
        .filter((id): id is string => typeof id === "string" && UUID_PATTERN.test(id))
    )
  );
  const [{ data: drops, error: dropsError }, offers] = await Promise.all([
    getDropsByProductIds(requestedIds),
    getOfferSettings(),
  ]);
  if (!drops) throw new Error(`Drop lookup failed: ${dropsError}`);
  const now = Date.now();
  const listings = new Map<unknown, Promise<BuyableListing>>();

  const drafts = await Promise.all(
    (rawItems as CheckoutItemInput[]).map(async (item): Promise<DraftLine> => {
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

      const isListing = item.listing !== undefined;
      const heather = !isListing && item.kind === "brand" && product.slug === BRAND_TEE_PRODUCT_SLUG && color === "Dark Heather";
      const { data: variant } = await findCheckoutVariant(product.id, size, color);
      const useProvider = heather && !variant;
      const selected = useProvider ? (await findCheckoutVariant(product.id, size, "Black")).data : variant;
      if (!selected || !isPurchasable(selected)) {
        fail(`${product.name} is not available in that option`);
      }
      if (!Number.isInteger(selected.price) || selected.price <= 0) {
        fail(`${product.name} has no price`);
      }
      const printifyProductId = selected.printifyProductId;
      const printifyVariantId = useProvider
        ? (await darkHeatherVariants(printifyProductId)).get(size)
        : selected.printifyVariantId;
      if (!printifyVariantId) fail("That tee size is unavailable in Dark Heather");
      const drop = drops.get(product.id);
      if (drop && !allowNonPublic) {
        const phase = dropPhase(drop, now);
        if (phase === "upcoming") fail(`${product.name} has not dropped yet`);
        if (phase === "ended") fail(`${product.name} has ended`);
      }
      if (isListing) {
        const pending = listings.get(item.listing) ?? buyableListing(item.listing);
        listings.set(item.listing, pending);
        const line = await pending
          .then((listing) => listedLine(listing, product, selected, !!drop))
          .catch((error) => (error instanceof ListingUnavailableError ? fail(error.message) : Promise.reject(error)));
        return {
          product,
          design: line.design,
          order: {
            productId: product.id,
            quantity: item.quantity,
            size: selected.size,
            color: selected.color,
            price: line.price,
            addonsTotal: 0,
            printifyProductId,
            printifyVariantId,
            illustrationMode: "ai",
            frontArtworkUrl: null,
            backArtworkUrl: null,
            downloadArtwork: false,
            includeSourceFiles: false,
            designerPriority: false,
            customersCornerOptIn: false,
            generatedCarImageId: null,
            customization: line.customization,
          },
        };
      }
      const lineKind = drop && item.kind === "bundle" ? undefined : lineKindOf(item.kind);

      if (lineKind === "brand") {
        return priceBrandTee(item, product, size, color, offers, {
          printifyProductId,
          printifyVariantId,
        });
      }

      const isDesigner = item.illustrationMode === "designer";
      const addons = item.addons ?? {};
      const includeSourceFiles = isDesigner && addons.includeSourceFiles === true;
      const designerPriority = isDesigner && addons.designerPriority === true;

      let frontArtworkUrl: string | null = null;
      let backArtworkUrl: string | null = null;
      let downloadArtwork = false;
      const customersCornerOptIn = item.customersCornerOptIn === true;
      const customization: OrderItemCustomization = {
        thumbnailUrl: optionalImageRef(item.thumbnailUrl),
        ...(customersCornerOptIn
          ? {
              cornerPhotoRef: isCornerPhotoRef(item.corner?.photoRef)
                ? item.corner.photoRef
                : undefined,
              cornerMockupUrl: isOwnStorageUrl(item.corner?.mockupUrl)
                ? item.corner.mockupUrl
                : undefined,
            }
          : {}),
      };
      const generatedCarImageId =
        !isDesigner &&
        typeof item.generatedCarImageId === "string" &&
        UUID_PATTERN.test(item.generatedCarImageId) &&
        (await carImageExists(item.generatedCarImageId))
          ? item.generatedCarImageId
          : null;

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
          cornerImageSide: side(designer.cornerImageSide),
          designerLayout: designerLayout(designer.designerLayout, product.type),
        });
        if (customization.designerLayout?.secondCar) customization.artworkSide = "back";
        if (drop) customization.backgroundUrl = drop.backgroundUrl;
      } else {
        frontArtworkUrl = optionalOwnUrl(item.artwork?.front, "front artwork") ?? null;
        backArtworkUrl = optionalOwnUrl(item.artwork?.back, "back artwork") ?? null;
        if (!frontArtworkUrl && !backArtworkUrl) {
          fail("Customize your design before checking out");
        }
        if (isFrontOnlyProduct(product.type) && !frontArtworkUrl) {
          fail(`${product.name} artwork must be on the front`);
        }
        if (addons.downloadArtwork === true) {
          const downloads = {
            downloadFullUrl: optionalOwnUrl(item.downloads?.full, "download"),
            downloadCarOnlyUrl: optionalDownloadRef(item.downloads?.carOnly),
            downloadSecondCarUrl: optionalDownloadRef(item.downloads?.secondCar),
          };
          if (!downloads.downloadFullUrl && !downloads.downloadCarOnlyUrl) {
            fail("Digital download files are missing. Re-add the item to your cart.");
          }
          downloadArtwork = true;
          Object.assign(customization, downloads);
        }
      }

      const oppositeSide: PrintSide | null = !oppositeSideEligible(product.type)
        ? null
        : isDesigner
          ? designerOppositeSide(customization)
          : frontArtworkUrl && backArtworkUrl
            ? otherSide(side(item.artworkSide) ?? "front")
            : null;
      if (oppositeSide) {
        customization.oppositeSide = oppositeSide;
        customization.oppositeSideFee = OPPOSITE_SIDE_PRICE_CENTS;
      }
      const unitPrice = selected.price + (oppositeSide ? OPPOSITE_SIDE_PRICE_CENTS : 0);

      const feeInput = [
        {
          quantity: item.quantity,
          illustrationMode: isDesigner ? "designer" : "ai",
          downloadArtwork,
          includeSourceFiles,
          designerPriority,
        },
      ];
      const addonsTotal =
        downloadArtworkFeeCents(feeInput) +
        designerIllustrationFeeCents(feeInput) +
        designerSourceFilesFeeCents(feeInput) +
        designerPriorityFeeCents(feeInput);

      if (drop) {
        customization.dropBackgroundUrl = drop.backgroundUrl;
        customization.dropBackgroundLabel = drop.backgroundLabel || undefined;
      }

      return {
        product,
        ...(drop ? { drop } : {}),
        order: {
          productId: product.id,
          quantity: item.quantity,
          size,
          color: color || null,
          price: unitPrice,
          addonsTotal,
          printifyProductId,
          printifyVariantId,
          illustrationMode: isDesigner ? "designer" : "ai",
          frontArtworkUrl,
          backArtworkUrl,
          downloadArtwork,
          includeSourceFiles,
          designerPriority,
          customersCornerOptIn,
          generatedCarImageId,
          customization: compact(customization),
        },
        ...(lineKind === "bundle" && !drop && typeof item.bundleSourceRef === "string"
          ? { bundleSourceRef: item.bundleSourceRef }
          : {}),
        ...(await wantedListing(item, isDesigner)),
      } satisfies DraftLine;
    })
  );

  if (drafts.every((line) => line.order.customization.lineKind === "brand")) {
    fail("The Motor Element tee is an add-on. Add a custom item to your cart first.");
  }

  if (!allowNonPublic) await assertDropStock(drafts);

  return applyListingFees(drafts).map((line, _index, lines) => applyBundlePricing(line, lines, offers));
}

export function dropStockMessage(name: string, left: number): string {
  return left <= 0 ? `${name} is sold out` : `Only ${left} of ${name} left`;
}

async function assertDropStock(lines: DraftLine[]): Promise<void> {
  const wanted = new Map<string, { drop: ProductDrop; name: string; quantity: number }>();
  for (const line of lines) {
    if (!line.drop || line.drop.stockCap === null) continue;
    const entry = wanted.get(line.drop.productId) ?? {
      drop: line.drop,
      name: line.product.name,
      quantity: 0,
    };
    entry.quantity += line.order.quantity;
    wanted.set(line.drop.productId, entry);
  }
  if (wanted.size === 0) return;

  const entries = Array.from(wanted.values());
  const { data: stock, error } = await getDropStock(entries.map((entry) => entry.drop));
  if (!stock) throw new Error(`Drop stock lookup failed: ${error}`);
  for (const entry of entries) {
    const left = stock.get(entry.drop.productId)?.left ?? 0;
    if (entry.quantity > left) fail(dropStockMessage(entry.name, left));
  }
}

function applyBundlePricing(line: DraftLine, all: DraftLine[], offers: CartOfferSettings): PricedLine {
  const { bundleSourceRef, ...priced } = line;
  if (!bundleSourceRef || !bundleAllows(offers, priced.order.productId) || offers.bundle.percent === 0) {
    return priced;
  }
  const sameDesign =
    priced.order.illustrationMode !== "designer" ||
    priced.order.customization.customerPhotoUrl === bundleSourceRef;
  const anchored = all.some(
    (anchor) =>
      !anchor.bundleSourceRef &&
      anchor.order.customization.lineKind !== "brand" &&
      anchor.product.type !== line.product.type &&
      designRefsOf(anchor).includes(bundleSourceRef)
  );
  if (!sameDesign || !anchored) return priced;
  return {
    ...priced,
    order: {
      ...priced.order,
      price: discountedPrice(priced.order.price, offers.bundle.percent),
      customization: {
        ...priced.order.customization,
        lineKind: "bundle",
        bundleDiscountPercent: offers.bundle.percent,
        listPrice: priced.order.price,
      },
    },
  };
}

function designRefsOf(line: DraftLine): string[] {
  const { order } = line;
  if (order.illustrationMode === "designer") {
    return order.customization.customerPhotoUrl ? [order.customization.customerPhotoUrl] : [];
  }
  return [order.frontArtworkUrl, order.backArtworkUrl].filter(
    (url): url is string => !!url
  );
}

function priceBrandTee(
  item: CheckoutItemInput,
  product: Product,
  size: string,
  color: string,
  offers: CartOfferSettings,
  ids: { printifyProductId: string; printifyVariantId: number }
): DraftLine {
  const brandColor = brandTeeColor(color);
  if (
    product.slug !== BRAND_TEE_PRODUCT_SLUG ||
    !brandColor ||
    !(BRAND_TEE_SIZES as readonly string[]).includes(size)
  ) {
    fail("That Motor Element tee option is not available");
  }
  const path = brandTeePrintPath(brandColor, item);
  if (!path) fail("Invalid Motor Element tee design or placement");
  return {
    product,
    order: {
      productId: product.id,
      quantity: item.quantity,
      size,
      color: brandColor,
      price: discountedPrice(BRAND_TEE_LIST_PRICE_CENTS, effectivePercent(offers.brandTee)),
      addonsTotal: 0,
      printifyProductId: ids.printifyProductId,
      printifyVariantId: ids.printifyVariantId,
      illustrationMode: "ai",
      frontArtworkUrl: new URL(path, siteUrl()).href,
      backArtworkUrl: null,
      downloadArtwork: false,
      includeSourceFiles: false,
      designerPriority: false,
      customersCornerOptIn: false,
      generatedCarImageId: null,
      customization: compact({
        thumbnailUrl: optionalImageRef(item.thumbnailUrl),
        lineKind: "brand" as const,
        teeDesign: item.teeDesign,
        teePosition: item.teePosition,
        listPrice: BRAND_TEE_LIST_PRICE_CENTS,
      }),
    },
  };
}

export function orderTotal(lines: PricedLine[]): number {
  return lines.reduce(
    (sum, { order }) => sum + order.price * order.quantity + order.addonsTotal,
    0
  );
}

function replaceableListPrice({ order }: PricedLine): number | undefined {
  const { lineKind, listPrice, ownerLinkPercent } = order.customization;
  return lineKind === "bundle" || ownerLinkPercent ? listPrice : undefined;
}

export function usesOwnerLink(lines: PricedLine[]): boolean {
  return lines.some(({ order }) => order.customization.ownerLinkPercent);
}

export function lineSavingsCents(lines: PricedLine[]): number {
  return lines.reduce((sum, line) => {
    const { price, quantity } = line.order;
    return sum + ((replaceableListPrice(line) ?? price) - price) * quantity;
  }, 0);
}

export function atListPrice(lines: PricedLine[]): PricedLine[] {
  return lines.map((line) => {
    const listPrice = replaceableListPrice(line);
    if (listPrice === undefined) return line;
    const customization = { ...line.order.customization };
    delete customization.lineKind;
    delete customization.bundleDiscountPercent;
    delete customization.ownerLinkPercent;
    delete customization.listPrice;
    return { ...line, order: { ...line.order, price: listPrice, customization } };
  });
}
