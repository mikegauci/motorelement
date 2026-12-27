import path from "node:path";
import sharp from "sharp";
import { computeAlphaBoundsRaw } from "@/lib/image/alphaBounds";
import { SHARE_BACKGROUNDS, type SharedTheme as Theme } from "./path";

const PICTURE = { width: 1080, height: 1350 };
const ARTWORK_AREA = { left: 140, top: 90, width: 800, height: 1040 };
const PREVIEW = { width: 1200, height: 630 };
const PREVIEW_ARTWORK = { width: 700, height: 550 };
const MAX_INPUT_PIXELS = 4096 * 4096;
export const MAX_PRINT_PIXELS = 7000 * 7000;

const VISIBLE_ALPHA = 128;
const FRINGE_REACH = 3;
const FRINGE_CONTRAST = 20;

const HIDDEN_DISTANCE = 42;
const HIDDEN_SHARE = 0.3;
const LOST_PART_SHARE = 0.012;
const LOST_PART_HIDDEN = 0.85;

type Rgb = [number, number, number];
type Raster = { data: Buffer; width: number; height: number };

const OVERLAYS: Record<Theme, "dark" | "light" | "red"> = {
  dark: "dark",
  light: "light",
  white: "light",
  red: "red",
  blue: "light",
};
const SHOWS_LIGHT_FRINGE: Theme[] = ["dark", "red", "blue"];

const backgroundRgb = (theme: Theme) =>
  [1, 3, 5].map((start) => parseInt(SHARE_BACKGROUNDS[theme].color.slice(start, start + 2), 16)) as Rgb;

export class SharePictureError extends Error {}

const luma = (data: Buffer, i: number) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];

const overlayPath = (theme: Theme) => path.join(process.cwd(), "public/images/share", `overlay-${OVERLAYS[theme]}.png`);

const rgb = ([r, g, b]: Rgb) => ({ r, g, b });

function neighbours(p: number, width: number, height: number) {
  const x = p % width;
  const list: number[] = [];
  if (x > 0) list.push(p - 1);
  if (x < width - 1) list.push(p + 1);
  if (p >= width) list.push(p - width);
  if (p < width * (height - 1)) list.push(p + width);
  return list;
}

function edgeDepths({ data, width, height }: Raster, limit: number) {
  const depth = new Uint8Array(width * height);
  let frontier: number[] = [];
  for (let p = 0; p < depth.length; p++) {
    if (data[p * 4 + 3] >= VISIBLE_ALPHA) continue;
    depth[p] = 255;
    frontier.push(p);
  }
  for (let level = 1; level <= limit; level++) {
    const next: number[] = [];
    for (const p of frontier) {
      for (const q of neighbours(p, width, height)) {
        if (depth[q]) continue;
        depth[q] = level;
        next.push(q);
      }
    }
    frontier = next;
  }
  return depth;
}

const NEARBY = Array.from({ length: (FRINGE_REACH * 2 + 1) ** 2 }, (_, i) => ({
  dx: (i % (FRINGE_REACH * 2 + 1)) - FRINGE_REACH,
  dy: Math.floor(i / (FRINGE_REACH * 2 + 1)) - FRINGE_REACH,
})).sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));

function removeLightFringe({ data, width, height }: Raster): Raster {
  const depth = edgeDepths({ data, width, height }, 1);
  const out = Buffer.from(data);
  for (let p = 0; p < depth.length; p++) {
    if (depth[p] === 0 || data[p * 4 + 3] < 8) continue;
    const x = p % width;
    const y = (p - x) / width;
    const inside = NEARBY.find(({ dx, dy }) => {
      const nx = x + dx;
      const ny = y + dy;
      return nx >= 0 && ny >= 0 && nx < width && ny < height && depth[ny * width + nx] === 0;
    });
    if (!inside) continue;
    const from = ((y + inside.dy) * width + x + inside.dx) * 4;
    if (luma(data, p * 4) - luma(data, from) < FRINGE_CONTRAST) continue;
    data.copy(out, p * 4, from, from + 3);
  }
  return { data: out, width, height };
}

function hiddenOn({ data, width, height }: Raster, background: Rgb) {
  const total = width * height;
  const visible = (p: number) => data[p * 4 + 3] >= VISIBLE_ALPHA;
  const blends = (p: number) =>
    Math.hypot(data[p * 4] - background[0], data[p * 4 + 1] - background[1], data[p * 4 + 2] - background[2]) <
    HIDDEN_DISTANCE;

  const hidden = new Uint8Array(total);
  const queue: number[] = [];
  for (let p = 0; p < total; p++) {
    const x = p % width;
    const onBorder = x === 0 || x === width - 1 || p < width || p >= total - width;
    if (!visible(p)) queue.push(p);
    else if (onBorder && blends(p)) {
      hidden[p] = 1;
      queue.push(p);
    }
  }
  for (let i = 0; i < queue.length; i++) {
    for (const q of neighbours(queue[i], width, height)) {
      if (hidden[q] || !visible(q) || !blends(q)) continue;
      hidden[q] = 1;
      queue.push(q);
    }
  }

  const seen = new Uint8Array(total);
  let area = 0;
  let covered = 0;
  let lost = 0;
  for (let start = 0; start < total; start++) {
    if (seen[start] || !visible(start)) continue;
    const part = [start];
    seen[start] = 1;
    let partHidden = 0;
    for (let i = 0; i < part.length; i++) {
      partHidden += hidden[part[i]];
      for (const q of neighbours(part[i], width, height)) {
        if (seen[q] || !visible(q)) continue;
        seen[q] = 1;
        part.push(q);
      }
    }
    area += part.length;
    covered += partHidden;
    if (partHidden / part.length >= LOST_PART_HIDDEN) lost += part.length;
  }
  return area ? { hidden: covered / area, lost: lost / area } : { hidden: 0, lost: 0 };
}

function chooseTheme(artwork: Raster): Theme {
  const dark = hiddenOn(artwork, backgroundRgb("dark"));
  if (dark.hidden < HIDDEN_SHARE && dark.lost < LOST_PART_SHARE) return "dark";
  const light = hiddenOn(artwork, backgroundRgb("light"));
  return light.hidden + light.lost < dark.hidden + dark.lost ? "light" : "dark";
}

async function readArtwork(source: Buffer, maxPixels: number): Promise<Raster> {
  const { data, info } = await sharp(source, { limitInputPixels: maxPixels }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const bounds = computeAlphaBoundsRaw(data, info.width, info.height, 8);
  if (!bounds) throw new SharePictureError("The artwork is empty.");
  const fitted = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .extract(bounds)
    .resize(ARTWORK_AREA.width, ARTWORK_AREA.height, { fit: "inside" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data: fitted.data, width: fitted.info.width, height: fitted.info.height };
}

export async function renderSharePicture(
  source: Buffer,
  { maxPixels = MAX_INPUT_PIXELS, theme: chosen }: { maxPixels?: number; theme?: Theme } = {}
): Promise<{ picture: Buffer; theme: Theme }> {
  const artwork = await readArtwork(source, maxPixels).catch((error) => {
    throw error instanceof SharePictureError ? error : new SharePictureError("The artwork couldn't be read.");
  });
  const theme = chosen ?? chooseTheme(artwork);
  const { data, width, height } = SHOWS_LIGHT_FRINGE.includes(theme) ? removeLightFringe(artwork) : artwork;
  const picture = await sharp({ create: { ...PICTURE, channels: 3, background: rgb(backgroundRgb(theme)) } })
    .composite([
      {
        input: data,
        raw: { width, height, channels: 4 },
        left: ARTWORK_AREA.left + Math.round((ARTWORK_AREA.width - width) / 2),
        top: ARTWORK_AREA.top + Math.round((ARTWORK_AREA.height - height) / 2),
      },
      { input: overlayPath(theme) },
    ])
    .jpeg({ quality: 88, chromaSubsampling: "4:4:4", mozjpeg: true })
    .toBuffer();
  return { picture, theme };
}

export async function renderLinkPreview(picture: Buffer, theme: Theme): Promise<Buffer> {
  const background = rgb(backgroundRgb(theme));
  const artwork = await sharp(await sharp(picture).extract(ARTWORK_AREA).toBuffer())
    .trim({ background, threshold: 16 })
    .resize(PREVIEW_ARTWORK.width, PREVIEW_ARTWORK.height, { fit: "inside" })
    .toBuffer({ resolveWithObject: true });
  const [mark, address] = await Promise.all(
    [
      { left: 860, top: 1170, width: 190, height: 140 },
      { left: 50, top: 1240, width: 310, height: 64 },
    ].map((area) => sharp(overlayPath(theme)).extract(area).resize({ width: Math.round(area.width * 0.8) }).toBuffer())
  );
  return sharp({ create: { ...PREVIEW, channels: 3, background } })
    .composite([
      {
        input: artwork.data,
        left: Math.round((PREVIEW.width - artwork.info.width) / 2),
        top: Math.round((PREVIEW.height - artwork.info.height) / 2),
      },
      { input: mark, left: 1020, top: 492 },
      { input: address, left: 30, top: 552 },
    ])
    .jpeg({ quality: 86, chromaSubsampling: "4:4:4", mozjpeg: true })
    .toBuffer();
}
