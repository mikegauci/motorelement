import { getChestPrintZone, getMockupPrintZone, getPrintExportMultiplier } from "@/components/shop/customizer/constants";
import type { Rect } from "@/components/shop/customizer/placement";
import type { PrintSide } from "@/lib/shop/oppositeSide";
import { isWallArt } from "@/lib/shop/wallArt";
import type { ProductType } from "@/types/product";
import { isApparel, type CornerProduct } from "./path";

const WALL_ART_FILL = 0.78;
const SAME_SHAPE = 0.01;
const CHEST_FILE_RATIO = 1.2;

interface ArtworkSource {
  type: ProductType;
  side: PrintSide;
  fileRatio: number;
  content: Rect;
}

function zoneRatio(type: ProductType, side: PrintSide, size: string | null) {
  const zone = getMockupPrintZone(type, side, size);
  return zone.widthPct / zone.heightPct;
}

function centered(scale: number): Rect {
  return { x: (1 - scale) / 2, y: (1 - scale) / 2, w: scale, h: scale };
}

function within(outer: Rect, inner: Rect): Rect {
  return { x: outer.x + inner.x * outer.w, y: outer.y + inner.y * outer.h, w: inner.w * outer.w, h: inner.h * outer.h };
}

function contain(ratio: number, zone: number, fill = 1): Rect {
  const w = fill * Math.min(1, ratio / zone);
  const h = fill * Math.min(1, zone / ratio);
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}

function fitInside(rect: Rect, limit: Rect): Rect {
  const scale = Math.min(1, limit.w / rect.w, limit.h / rect.h);
  const w = rect.w * scale;
  const h = rect.h * scale;
  const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
  return {
    x: clamp(rect.x + (rect.w - w) / 2, limit.x, limit.x + limit.w - w),
    y: clamp(rect.y + (rect.h - h) / 2, limit.y, limit.y + limit.h - h),
    w,
    h,
  };
}

export function printAreaRect(type: ProductType, side: PrintSide): Rect {
  return centered(isApparel(type) ? 1 / getPrintExportMultiplier(type, side) : 1);
}

function printFileRect({ type, side, fileRatio }: ArtworkSource): Rect {
  if (type === "hoodie" && side === "front" && fileRatio > CHEST_FILE_RATIO) {
    const zone = getMockupPrintZone(type, side);
    const chest = getChestPrintZone(type);
    const area = {
      x: (chest.xPct - zone.xPct) / zone.widthPct,
      y: (chest.yPct - zone.yPct) / zone.heightPct,
      w: chest.widthPct / zone.widthPct,
      h: chest.heightPct / zone.heightPct,
    };
    return within(area, contain(fileRatio, chest.printWidth / chest.printHeight));
  }
  return within(printAreaRect(type, side), contain(fileRatio, zoneRatio(type, side, null)));
}

export function hasPrintShape(fileRatio: number, { type, side, size }: { type: ProductType; side: PrintSide; size: string | null }) {
  return Math.abs(fileRatio / zoneRatio(type, side, size) - 1) < SAME_SHAPE;
}

export function placeArtwork(source: ArtworkSource, target: { type: CornerProduct; side: PrintSide; size: string | null }): Rect {
  const targetRatio = zoneRatio(target.type, target.side, target.size);
  if (isApparel(source.type) && isApparel(target.type)) {
    const onSource = within(printFileRect(source), source.content);
    const placed = within(contain(zoneRatio(source.type, source.side, null), targetRatio), onSource);
    return source.type === target.type ? placed : fitInside(placed, printAreaRect(target.type, target.side));
  }
  const contentRatio = (source.content.w * source.fileRatio) / source.content.h;
  if (!isWallArt(target.type)) return contain(contentRatio, targetRatio);
  if (!isWallArt(source.type)) return contain(contentRatio, targetRatio, WALL_ART_FILL);
  if (hasPrintShape(source.fileRatio, target)) return source.content;
  return contain(contentRatio, targetRatio, Math.max(WALL_ART_FILL, source.content.w, source.content.h));
}
