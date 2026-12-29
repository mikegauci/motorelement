import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import {
  COMPOSITE,
  cornerBadge,
  findBackgroundPreset,
  getBlankMockupImage,
  getCornerPrintZone,
  getMockupPrintZone,
  resolveCornerLogoPresetSrc,
} from "@/components/shop/customizer/constants";
import { drawMockup } from "@/lib/customersCorner/artwork";
import type { PrintSide } from "@/lib/shop/oppositeSide";
import {
  showcaseFonts,
  showcaseProducts,
  type Showcase,
  type ShowcaseDesign,
} from "./model";

const SIZE = 1600;
const CANVAS_HEIGHT = 2000;
const MOCKUP_WIDTH = 1200;
const FONT_WITH_SLASHED_ZERO: ShowcaseDesign["font"] = "road-rage";
const CHEST_CAR_WIDTH = 0.3;
const CHEST_BADGE_SCALE = 1.5;
const CHEST_TOP = 0.03;
const CHEST_RIGHT = 0.04;
const INK = { light: "#111111", dark: "#ffffff" };
const GARMENT_HEX = {
  black: "#161616",
  white: "#ffffff",
  navy: "#1f2a44",
  grey: "#c4c5c8",
} as const;

const publicFile = (src: string) => path.join(process.cwd(), "public", src);
const isLight = (color: ShowcaseDesign["color"]) =>
  color === "white" || color === "grey";
export const isApparelProduct = (product: ShowcaseDesign["product"]) =>
  ["t-shirt", "hoodie"].includes(showcaseProducts[product].type);

export function usableDesign(
  design: ShowcaseDesign,
  make: string | null,
): ShowcaseDesign {
  const colors: readonly string[] = showcaseProducts[design.product].colors;
  return {
    ...design,
    color: colors.includes(design.color) ? design.color : "black",
    layout:
      design.layout === "back-badge" && !cornerBadge("badge-" + make)
        ? "back-car"
        : design.layout,
  };
}

async function drawText(
  text: string,
  { font, color }: ShowcaseDesign,
  width: number,
  height: number,
) {
  const [family, file] = showcaseFonts[font];
  const capitals = text.toUpperCase();
  const safe = (
    font === FONT_WITH_SLASHED_ZERO ? capitals.replace(/0/g, "O") : capitals
  )
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return sharp({
    text: {
      text: `<span foreground="${INK[isLight(color) ? "light" : "dark"]}">${safe}</span>`,
      font: family,
      fontfile: publicFile("fonts/" + file),
      rgba: true,
      width,
      height,
      align: "centre",
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
}

export async function composeArtwork(
  cutout: Buffer,
  design: ShowcaseDesign,
): Promise<Buffer> {
  const layers: OverlayOptions[] = [];
  const width = Math.round(SIZE * COMPOSITE.bgWidthPct);
  const left = Math.round((SIZE - width) / 2);
  const preset = findBackgroundPreset(design.background, design.color);
  let bottom = 0;
  if (preset) {
    const { data, info } = await sharp(publicFile(preset.src))
      .resize({ width })
      .png()
      .toBuffer({ resolveWithObject: true });
    const top = Math.round(SIZE * COMPOSITE.bgTopPct);
    layers.push({ input: data, left, top });
    bottom = top + info.height;
  }
  const car = await sharp(cutout)
    .resize({ width, height: Math.round(SIZE * 0.7), fit: "inside" })
    .png()
    .toBuffer({ resolveWithObject: true });
  const carBottom = Math.round(SIZE * (1 - COMPOSITE.carLiftPct));
  layers.push({
    input: car.data,
    left: Math.round((SIZE - car.info.width) / 2),
    top: carBottom - car.info.height,
  });
  bottom = Math.max(bottom, carBottom) + Math.round(SIZE * 0.025);
  for (const [text, height] of [
    [design.title, 0.11],
    [design.subtitle, 0.05],
  ] as const) {
    if (!text) continue;
    const line = await drawText(text, design, width, Math.round(SIZE * height));
    layers.push({
      input: line.data,
      left: Math.round((SIZE - line.info.width) / 2),
      top: bottom,
    });
    bottom += line.info.height + Math.round(SIZE * 0.018);
  }
  const flat = await sharp({
    create: {
      width: SIZE,
      height: CANVAS_HEIGHT,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(layers)
    .png()
    .toBuffer();
  return sharp(flat)
    .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 })
    .png()
    .toBuffer();
}

export async function artworkPicture(
  artwork: Buffer,
  color: ShowcaseDesign["color"],
): Promise<Buffer> {
  const background = GARMENT_HEX[color];
  return sharp(artwork)
    .flatten({ background })
    .resize(1080, 1080, { fit: "contain", background })
    .extend({ top: 60, bottom: 60, left: 60, right: 60, background })
    .webp({ quality: 88 })
    .toBuffer();
}

async function largeMockup(
  artwork: Buffer,
  { product, color }: ShowcaseDesign,
  side: PrintSide,
): Promise<Buffer> {
  const { type } = showcaseProducts[product];
  const { width = 1, height = 1 } = await sharp(artwork).metadata();
  if (type === "mug") {
    const zone = getMockupPrintZone(type, "front", "11oz");
    const print = await sharp(artwork)
      .resize(
        Math.round(zone.widthPct * MOCKUP_WIDTH),
        Math.round(zone.heightPct * MOCKUP_WIDTH),
        { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } },
      )
      .png()
      .toBuffer();
    return sharp(publicFile(getBlankMockupImage(type, color, "front", "11oz")!))
      .resize(MOCKUP_WIDTH, MOCKUP_WIDTH, {
        fit: "contain",
        background: "#ffffff",
      })
      .flatten({ background: "#ffffff" })
      .composite([
        {
          input: print,
          left: Math.round(zone.xPct * MOCKUP_WIDTH),
          top: Math.round(zone.yPct * MOCKUP_WIDTH),
        },
      ])
      .webp({ quality: 92 })
      .toBuffer();
  }
  const size =
    type === "poster" ? "18×24" : type === "canvas" ? "16×20" : null;
  const mockup = await drawMockup(
    {
      art: artwork,
      type: "t-shirt",
      side: "back",
      fileRatio: width / height,
      content: { x: 0, y: 0, w: 1, h: 1 },
    },
    { type, color, side, size },
    MOCKUP_WIDTH,
  );
  if (!mockup) throw new Error("No blank product for this design");
  return sharp(mockup).webp({ quality: 92 }).toBuffer();
}

async function chestMockup(
  cutout: Buffer,
  { design, car }: Pick<Showcase, "design" | "car">,
): Promise<Buffer> {
  const { type } = showcaseProducts[design.product];
  const zone = getCornerPrintZone(type, "front");
  const badge =
    design.layout === "back-badge" ? cornerBadge("badge-" + car.make) : null;
  const share = badge ? badge.sizePct * CHEST_BADGE_SCALE : CHEST_CAR_WIDTH;
  const width = Math.round(share * zone.widthPct * MOCKUP_WIDTH);
  const input = await sharp(
    badge
      ? publicFile(
          resolveCornerLogoPresetSrc("badge-" + car.make, design.color),
        )
      : cutout,
  )
    .resize({ width })
    .png()
    .toBuffer();
  return sharp(publicFile(getBlankMockupImage(type, design.color, "front")!))
    .resize(MOCKUP_WIDTH, MOCKUP_WIDTH, {
      fit: "contain",
      background: "#ffffff",
    })
    .flatten({ background: "#ffffff" })
    .composite([
      {
        input,
        left: Math.round(
          (zone.xPct + zone.widthPct * (1 - CHEST_RIGHT)) * MOCKUP_WIDTH -
            width,
        ),
        top: Math.round(
          (zone.yPct + zone.heightPct * CHEST_TOP) * MOCKUP_WIDTH,
        ),
      },
    ])
    .webp({ quality: 92 })
    .toBuffer();
}

export async function flatMockups(
  artwork: Buffer,
  cutout: Buffer,
  show: Pick<Showcase, "design" | "car">,
): Promise<Buffer[]> {
  const { design } = show;
  if (!isApparelProduct(design.product) || design.layout === "front")
    return [await largeMockup(artwork, design, "front")];
  return Promise.all([
    largeMockup(artwork, design, "back"),
    chestMockup(cutout, show),
  ]);
}
