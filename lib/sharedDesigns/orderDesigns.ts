import { storedDownloadObject } from "@/lib/downloads/privateDownloads";
import { captureServerError } from "@/lib/observability/server";
import { PAID_ORDER_STATUSES } from "@/lib/shop/downloadArtwork";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Order, OrderItem } from "@/types/order";
import { replaceSharedPicture, storeSharedDesign } from "./designs";
import type { SharedDesignSource, SharedTheme } from "./path";
import { MAX_PRINT_PIXELS, renderSharePicture } from "./picture";

type StoredFile = NonNullable<ReturnType<typeof storedDownloadObject>>;
type Candidate = { item: OrderItem; file: StoredFile };

export class NotShareableError extends Error {}

const isBundle = (item: OrderItem) => item.customization?.lineKind === "bundle";

export function mainArtworkSide(item: Pick<OrderItem, "customization" | "illustrationMode">): "front" | "back" {
  const { artworkSide, oppositeSide } = item.customization ?? {};
  const isBack = oppositeSide && item.illustrationMode === "ai" ? oppositeSide === "front" : artworkSide === "back";
  return isBack ? "back" : "front";
}

function mainArtwork(item: OrderItem) {
  return mainArtworkSide(item) === "back" ? item.backArtworkUrl ?? item.frontArtworkUrl : item.frontArtworkUrl ?? item.backArtworkUrl;
}

function candidates(order: Order): Candidate[] {
  if (!PAID_ORDER_STATUSES.includes(order.status) || order.offerParentId) return [];
  return (order.items ?? [])
    .filter((item) => item.customization?.lineKind !== "brand" && !item.customization?.listing)
    .filter((item) => item.illustrationMode !== "designer" || item.artworkApprovedAt)
    .flatMap((item) => {
      const file = storedDownloadObject(mainArtwork(item) ?? undefined);
      return file ? [{ item, file }] : [];
    })
    .sort((a, b) => Number(isBundle(a.item)) - Number(isBundle(b.item)) || a.item.id.localeCompare(b.item.id));
}

function isBundleOf(bundle: OrderItem, item: OrderItem) {
  if (!isBundle(bundle) || bundle.illustrationMode !== item.illustrationMode) return false;
  return item.illustrationMode === "designer"
    ? !!item.customization?.customerPhotoUrl && bundle.customization?.customerPhotoUrl === item.customization.customerPhotoUrl
    : !!item.generatedCarImageId && bundle.generatedCarImageId === item.generatedCarImageId;
}

async function fileVersion({ bucket, path }: StoredFile) {
  const { data } = await requireServiceClient().storage.from(bucket).info(path);
  return data ? data.etag ?? path : null;
}

async function shareableItems(order: Order): Promise<Candidate[]> {
  const versions = await Promise.all(
    candidates(order).map(async (candidate) => ({ ...candidate, version: await fileVersion(candidate.file) }))
  );
  const found = versions.filter(({ version }) => version);
  return found.filter(({ item, version }, index) => {
    const sameFile = found.findIndex((other) => other.version === version) < index;
    return !sameFile && !found.some((other) => !isBundle(other.item) && isBundleOf(item, other.item));
  });
}

export async function shareableItemIds(orders: Order[]): Promise<Set<string>> {
  const items = await Promise.all(orders.map(shareableItems)).catch(async (error) => {
    await captureServerError(error, "shared_designs", { step: "order_items" });
    return [];
  });
  return new Set(items.flat().map(({ item }) => item.id));
}

async function liveItemLink(itemId: string) {
  const { data, error } = await requireServiceClient()
    .from("shared_designs")
    .select("id,token,theme,picture_path")
    .eq("order_item_id", itemId)
    .is("removed_at", null)
    .maybeSingle();
  if (error) throw new Error(`Shared order item: ${error.message}`);
  return data;
}

export async function shareOrderItem(order: Order, itemId: string, source: SharedDesignSource, chosen?: SharedTheme) {
  const shareable = (await shareableItems(order)).find(({ item }) => item.id === itemId);
  if (!shareable) throw new NotShareableError("This artwork can't be shared.");
  const existing = await liveItemLink(itemId);
  if (existing && (!chosen || existing.theme === chosen)) return { token: existing.token, key: null };

  const { bucket, path } = shareable.file;
  const { data, error } = await requireServiceClient().storage.from(bucket).download(path);
  if (error) throw new Error(`Order artwork: ${error.message}`);
  const { picture, theme } = await renderSharePicture(Buffer.from(await data.arrayBuffer()), {
    maxPixels: MAX_PRINT_PIXELS,
    theme: chosen,
  });
  if (existing?.picture_path) {
    const replaced = await replaceSharedPicture({ id: existing.id, picturePath: existing.picture_path }, picture, theme);
    if (!replaced) throw new NotShareableError("This link just changed. Please try again.");
    return { token: existing.token, key: null };
  }
  try {
    return await storeSharedDesign(picture, {
      theme,
      product_id: shareable.item.productId,
      customer_id: order.customerId,
      source,
      order_id: order.id,
      order_item_id: itemId,
    });
  } catch (failure) {
    const other = await liveItemLink(itemId);
    if (other) return { token: other.token, key: null };
    throw failure;
  }
}
