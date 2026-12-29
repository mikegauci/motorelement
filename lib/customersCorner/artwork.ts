import { randomUUID } from "node:crypto";
import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import { getBlankMockupImage, getMockupPrintZone } from "@/components/shop/customizer/constants";
import type { Rect } from "@/components/shop/customizer/placement";
import { storedDownloadObject } from "@/lib/downloads/privateDownloads";
import { computeAlphaBoundsRaw } from "@/lib/image/alphaBounds";
import { otherSide, oppositeSideEligible, type PrintSide } from "@/lib/shop/oppositeSide";
import { isWallArtSize } from "@/lib/shop/wallArt";
import { mainArtworkSide } from "@/lib/sharedDesigns/orderDesigns";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { OrderItem } from "@/types/order";
import type { ProductType } from "@/types/product";
import { isApparel, type CornerProduct, type PreviewOptions } from "./path";
import { placeArtwork, printAreaRect } from "./placement";

const PREVIEW_BUCKET = "customers-corner";
const PREVIEW_MAX_EDGE = 1200;
const SCAN_EDGE = 1024;
const MAX_PRINT_PIXELS = 7000 * 7000;
const INK_OPACITY = 0.92;
const WALL_ART_COLORS = ["black", "white"];

export class ListingArtworkError extends Error {}

type PreviewFile = {
  path: string;
  fileRatio: number;
  content: Pick<Rect, "x" | "y" | "w" | "h">;
};

export type ListingArtwork = { type: ProductType } & Partial<Record<PrintSide, PreviewFile>>;

const bucket = () => requireServiceClient().storage.from(PREVIEW_BUCKET);

async function contentOf(file: Buffer, width: number, height: number): Promise<Rect> {
  const { data, info } = await sharp(file, { limitInputPixels: MAX_PRINT_PIXELS })
    .resize(SCAN_EDGE, SCAN_EDGE, { fit: "inside", withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const bounds = computeAlphaBoundsRaw(data, info.width, info.height);
  if (!bounds) throw new ListingArtworkError("The print file is empty.");
  const x = Math.floor((bounds.left / info.width) * width);
  const y = Math.floor((bounds.top / info.height) * height);
  const w = Math.min(width - x, Math.ceil((bounds.width / info.width) * width));
  const h = Math.min(height - y, Math.ceil((bounds.height / info.height) * height));
  return { x, y, w, h };
}

export async function openPrintFile(source: string) {
  const object = storedDownloadObject(source);
  if (!object) throw new ListingArtworkError("The print file for this item can't be opened.");
  const { data, error } = await requireServiceClient().storage.from(object.bucket).download(object.path);
  if (error || !data) throw new ListingArtworkError("The print file for this item is missing.");
  const file = Buffer.from(await data.arrayBuffer());
  const { width, height } = await sharp(file, { limitInputPixels: MAX_PRINT_PIXELS }).metadata();
  const content = await contentOf(file, width, height);
  return {
    trimmed: sharp(file, { limitInputPixels: MAX_PRINT_PIXELS }).extract({
      left: content.x,
      top: content.y,
      width: content.w,
      height: content.h,
    }),
    fileRatio: width / height,
    content: { x: content.x / width, y: content.y / height, w: content.w / width, h: content.h / height },
  };
}

async function previewOf(source: string): Promise<PreviewFile> {
  const { trimmed, fileRatio, content } = await openPrintFile(source);
  const preview = await trimmed
    .resize(PREVIEW_MAX_EDGE, PREVIEW_MAX_EDGE, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 88 })
    .toBuffer();
  const name = `${randomUUID()}.webp`;
  const upload = await bucket().upload(name, preview, { contentType: "image/webp" });
  if (upload.error) throw new Error(`Listing preview upload: ${upload.error.message}`);
  return { path: name, fileRatio, content };
}

export async function createListingArtwork(item: OrderItem, type: ProductType) {
  const files = { front: item.frontArtworkUrl, back: item.backArtworkUrl };
  const wanted = mainArtworkSide(item);
  const mainSide = files[wanted] ? wanted : otherSide(wanted);
  const main = files[mainSide];
  if (!main) throw new ListingArtworkError("This item has no print file.");
  const second = oppositeSideEligible(type) ? files[otherSide(mainSide)] : null;
  const artwork: ListingArtwork = { type, [mainSide]: await previewOf(main) };
  try {
    if (second) artwork[otherSide(mainSide)] = await previewOf(second);
  } catch (error) {
    await deleteListingArtwork(artwork);
    throw error;
  }
  const preview = artwork[mainSide]!;
  return {
    artwork,
    main_side: mainSide,
    two_sided: !!second,
    landscape: (preview.content.w * preview.fileRatio) / preview.content.h > 1,
  };
}

export async function deleteListingArtwork(artwork: ListingArtwork) {
  const paths = [artwork.front, artwork.back].flatMap((file) => (file ? [file.path] : []));
  const { error } = await bucket().remove(paths);
  if (error) console.error("[customers-corner] preview removal failed", error.message);
}

export async function sweepListingPreviews() {
  const { data, error } = await requireServiceClient().rpc("orphaned_corner_previews");
  if (error) throw new Error(`Listing preview cleanup: ${error.message}`);
  if (data.length > 0) {
    const removed = await bucket().remove(data);
    if (removed.error) throw new Error(`Listing preview cleanup: ${removed.error.message}`);
  }
  return { previewsDeleted: data.length };
}

function blankFor({ type, color, side, size }: PreviewOptions) {
  if (!isApparel(type) && !(WALL_ART_COLORS.includes(color) && size && isWallArtSize(type as "poster" | "canvas", size))) {
    return null;
  }
  return getBlankMockupImage(type, color, side, size);
}

function visible(rect: Rect, clip: Rect) {
  const left = Math.max(rect.x, clip.x, 0);
  const top = Math.max(rect.y, clip.y, 0);
  const right = Math.min(rect.x + rect.w, clip.x + clip.w, 1);
  const bottom = Math.min(rect.y + rect.h, clip.y + clip.h, 1);
  return right > left && bottom > top ? { left, top, right, bottom } : null;
}

export function sourceSide(source: ProductType, mainSide: PrintSide, target: CornerProduct, side: PrintSide): PrintSide | null {
  if (isApparel(source) && isApparel(target)) return side;
  return side === "front" ? mainSide : null;
}

export async function drawArtwork(
  art: Buffer,
  place: Rect,
  area: Rect,
  canvas: { width: number; height: number },
  opacity = 1
): Promise<OverlayOptions | null> {
  const part = visible(place, area);
  if (!part) return null;
  const size = { w: Math.max(1, Math.round(place.w * canvas.width)), h: Math.max(1, Math.round(place.h * canvas.height)) };
  const crop = {
    left: Math.min(size.w - 1, Math.round((part.left - place.x) * canvas.width)),
    top: Math.min(size.h - 1, Math.round((part.top - place.y) * canvas.height)),
  };
  const left = Math.round(part.left * canvas.width);
  const top = Math.round(part.top * canvas.height);
  const { data: input, info } = await sharp(art, { limitInputPixels: MAX_PRINT_PIXELS })
    .resize(size.w, size.h, { fit: "fill" })
    .ensureAlpha()
    .extract({
      ...crop,
      width: Math.min(size.w - crop.left, canvas.width - left, Math.max(1, Math.round((part.right - part.left) * canvas.width))),
      height: Math.min(size.h - crop.top, canvas.height - top, Math.max(1, Math.round((part.bottom - part.top) * canvas.height))),
    })
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (opacity < 1) for (let alpha = 3; alpha < input.length; alpha += 4) input[alpha] = Math.round(input[alpha] * opacity);
  return { input, raw: { width: info.width, height: info.height, channels: 4 }, left, top };
}

export async function drawMockup(
  { art, ...source }: { art: Buffer; type: ProductType; side: PrintSide; fileRatio: number; content: Rect },
  options: PreviewOptions,
  width: number
): Promise<Buffer | null> {
  const blank = blankFor(options);
  if (!blank) return null;
  const target = isApparel(options.type) ? options.side : "front";
  const zone = getMockupPrintZone(options.type, target, options.size);
  const onMockup = (rect: Rect): Rect => ({
    x: zone.xPct + rect.x * zone.widthPct,
    y: zone.yPct + rect.y * zone.heightPct,
    w: rect.w * zone.widthPct,
    h: rect.h * zone.heightPct,
  });
  const layer = await drawArtwork(
    art,
    onMockup(placeArtwork(source, { ...options, side: target })),
    onMockup(printAreaRect(options.type, target)),
    { width, height: width },
    INK_OPACITY
  );
  return sharp(path.join(process.cwd(), "public", blank))
    .resize(width, width, { fit: "contain", background: "#ffffff" })
    .composite(layer ? [layer] : [])
    .jpeg({ quality: 86 })
    .toBuffer();
}

export async function renderListingPreview(
  artwork: ListingArtwork,
  mainSide: PrintSide,
  options: PreviewOptions,
  width: number
): Promise<Buffer | null> {
  const side = sourceSide(artwork.type, mainSide, options.type, isApparel(options.type) ? options.side : "front");
  const file = side && artwork[side];
  if (!file || !blankFor(options)) return null;
  const { data, error } = await bucket().download(file.path);
  if (error || !data) return null;
  const art = Buffer.from(await data.arrayBuffer());
  return drawMockup({ art, type: artwork.type, side, fileRatio: file.fileRatio, content: file.content }, options, width);
}
