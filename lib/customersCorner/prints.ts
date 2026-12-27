import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { getPrintAreaSize } from "@/components/shop/customizer/constants";
import type { Rect } from "@/components/shop/customizer/placement";
import { ARTWORK, artworkUrl } from "@/lib/downloads/artwork";
import { captureServerError } from "@/lib/observability/server";
import { otherSide, type PrintSide } from "@/lib/shop/oppositeSide";
import { isWallArt } from "@/lib/shop/wallArt";
import { getProductById } from "@/lib/supabase/queries/products";
import { buildPublicUrl, datedPath, requireServiceClient, uploadToStorage } from "@/lib/supabase/storage";
import type { ListedDesign, OrderItem } from "@/types/order";
import { drawArtwork, drawMockup, openPrintFile, sourceSide } from "./artwork";
import { isApparel, PAGE_IMAGE_WIDTH, type CornerProduct } from "./path";
import { hasPrintShape, placeArtwork, printAreaRect } from "./placement";

type Target = { type: CornerProduct; side: PrintSide; size: string };

function inPrintFile(place: Rect, area: Rect): Rect {
  return { x: (place.x - area.x) / area.w, y: (place.y - area.y) / area.h, w: place.w / area.w, h: place.h / area.h };
}

async function printSide(source: ListedDesign["source"], side: PrintSide, target: Target) {
  const url = source[side];
  if (!url) throw new Error("The listed design has no print file for this side");
  const file = await openPrintFile(url);
  const art = { type: source.type, side, fileRatio: file.fileRatio, content: file.content };
  const sameFile =
    source.type === target.type
      ? isApparel(target.type) || hasPrintShape(file.fileRatio, target)
      : isWallArt(source.type) && isWallArt(target.type) && hasPrintShape(file.fileRatio, target);
  const trimmed = await file.trimmed.png({ compressionLevel: 1 }).toBuffer();
  if (sameFile) return { url, art, trimmed };

  const canvas = getPrintAreaSize(target.type, target.side, target.size);
  const layer = await drawArtwork(
    trimmed,
    inPrintFile(placeArtwork(art, target), printAreaRect(target.type, target.side)),
    { x: 0, y: 0, w: 1, h: 1 },
    canvas
  );
  if (!layer) throw new Error("The listed design falls outside the print area");
  const print = await sharp({ create: { ...canvas, channels: 4, background: "#00000000" } })
    .composite([layer])
    .png()
    .toBuffer();
  const path = datedPath("prints", `${randomUUID()}.png`);
  await uploadToStorage(requireServiceClient(), ARTWORK, path, print, "image/png");
  return { url: artworkUrl(path), art, trimmed };
}

async function savePicture(main: Awaited<ReturnType<typeof printSide>>, item: OrderItem, target: Target) {
  try {
    const picture = await drawMockup({ ...main.art, art: main.trimmed }, { ...target, color: (item.color ?? "").toLowerCase() }, PAGE_IMAGE_WIDTH);
    if (!picture) return null;
    const path = datedPath("mockups", `${randomUUID()}.jpg`);
    await uploadToStorage(requireServiceClient(), "artwork", path, picture, "image/jpeg");
    return buildPublicUrl("artwork", path);
  } catch (error) {
    await captureServerError(error, "customers_corner", { step: "order_picture", itemId: item.id });
    return null;
  }
}

async function preparePrint(item: OrderItem): Promise<OrderItem> {
  const listing = item.customization?.listing;
  if (!listing || item.frontArtworkUrl || item.backArtworkUrl) return item;
  const { data: product, error } = await getProductById(item.productId);
  if (!product) throw new Error(`Listed design product: ${error}`);
  const type = product.type as CornerProduct;
  const { source } = listing;
  const sides: PrintSide[] =
    isApparel(type) && isApparel(source.type) ? [source.mainSide, otherSide(source.mainSide)].filter((side) => source[side]) : ["front"];

  const urls: Partial<Record<PrintSide, string>> = {};
  let thumbnailUrl: string | null = null;
  for (const side of sides) {
    const target = { type, side, size: item.size };
    const print = await printSide(source, sourceSide(source.type, source.mainSide, type, side)!, target);
    urls[side] = print.url;
    if (side === sides[0]) thumbnailUrl = await savePicture(print, item, target);
  }

  const customization = { ...item.customization, ...(thumbnailUrl && { thumbnailUrl }) };
  const saved = await requireServiceClient()
    .from("order_items")
    .update({
      front_artwork_url: urls.front ?? null,
      back_artwork_url: urls.back ?? null,
      customization: JSON.parse(JSON.stringify(customization)),
    })
    .eq("id", item.id)
    .select("id");
  if (saved.error || saved.data.length === 0) throw new Error(`Listed design print: ${saved.error?.message ?? "item is gone"}`);
  return { ...item, frontArtworkUrl: urls.front ?? null, backArtworkUrl: urls.back ?? null, customization };
}

export async function prepareListedPrints(items: OrderItem[]): Promise<OrderItem[]> {
  const ready: OrderItem[] = [];
  for (const item of items) ready.push(await preparePrint(item));
  return ready;
}
