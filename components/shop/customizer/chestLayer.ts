import { cornerEdgeInset, getChestPrintZone } from './constants'
import { drawArtworkClipped, letterbox, printZoneRect } from './canvas'
import {
  canvasToBlob,
  drawCornerItems,
  drawFreeText,
  getFreeTextBounds,
  layoutCornerItems,
  drawMockupCanvas,
  getCarAlphaBounds,
  loadImageElement,
  type CornerAnchor,
} from './helpers'
import type { Rect } from './placement'
import type { PrintZoneCorner, PrintZoneCornerImage, TextLayer } from './types'

export type ChestCorner = PrintZoneCorner

export interface ChestLayer {
  carUrl: string
  corner: ChestCorner
  sizePct: number
  logo: PrintZoneCornerImage | null
  texts: TextLayer[]
}

export const CHEST_SIZE_RANGE = { min: 0.3, max: 0.6, initial: 0.5 }
export const DEFAULT_CHEST_CORNER: ChestCorner = 'top-right'

const MOCKUP_WIDTH = 2000
const MEASURE_WIDTH = 512
const CENTERED = { xPct: 0.5, yPct: 0.5, scale: 1 }

export function clampChestSizePct(value: number) {
  return Math.min(CHEST_SIZE_RANGE.max, Math.max(CHEST_SIZE_RANGE.min, value))
}

export function freeLogoCorner(corner: PrintZoneCorner, taken: ChestCorner): PrintZoneCorner {
  if (corner !== taken) return corner
  return taken.endsWith('left')
    ? taken.startsWith('top') ? 'top-right' : 'bottom-right'
    : taken.startsWith('top') ? 'top-left' : 'bottom-left'
}

function cornerPosition(corner: PrintZoneCorner, canvas: HTMLCanvasElement, w: number, h: number) {
  const margin = Math.min(canvas.width, canvas.height) * cornerEdgeInset().y
  return {
    x: corner.endsWith('left') ? margin : canvas.width - margin - w,
    y: corner.startsWith('top') ? margin : canvas.height - margin - h,
  }
}

export interface ChestImages {
  carUrl: string
  logoSrc: string | null
  car: HTMLImageElement
  logo: HTMLImageElement | null
}

export interface ChestShapes {
  car: Rect
  logo: Rect | null
  texts: Array<{ id: string; rect: Rect; corner: boolean }>
}

export async function loadChestImages(carUrl: string, logoSrc: string | null): Promise<ChestImages> {
  const [car, logo] = await Promise.all([
    loadImageElement(carUrl),
    logoSrc ? loadImageElement(logoSrc) : Promise.resolve(null),
  ])
  return { carUrl, logoSrc, car, logo }
}

function placeChestLayer(canvas: HTMLCanvasElement, layer: ChestLayer, images: ChestImages, artUnitPct: number) {
  const crop = getCarAlphaBounds(images.car) ?? {
    minX: 0,
    minY: 0,
    w: images.car.naturalWidth,
    h: images.car.naturalHeight,
  }
  const unit = canvas.width * artUnitPct
  const w = unit * clampChestSizePct(layer.sizePct)
  const h = w * (crop.h / crop.w)
  return {
    unit,
    crop,
    car: { ...cornerPosition(layer.corner, canvas, w, h), w, h },
    items: {
      layers: layer.texts,
      logo: layer.logo,
      logoElement: images.logo,
      taken: { corner: layer.corner, w, h },
      anchorFor: (corner: PrintZoneCorner): CornerAnchor => ({
        ...cornerPosition(corner, canvas, 0, 0),
        horizontal: corner.endsWith('left') ? 'left' : 'right',
        vertical: corner.startsWith('top') ? 'top' : 'bottom',
        printZoneWidth: unit,
        printZoneHeight: unit,
      }),
    },
  }
}

function sizeChestCanvas(canvas: HTMLCanvasElement, productType: string, width?: number) {
  const zone = getChestPrintZone(productType)
  canvas.width = width ?? zone.printWidth
  canvas.height = Math.round(canvas.width * (zone.printHeight / zone.printWidth))
  return zone.artUnitPct
}

export function drawChestLayer(
  canvas: HTMLCanvasElement,
  layer: ChestLayer,
  images: ChestImages,
  productType: string,
  width?: number,
) {
  const artUnitPct = sizeChestCanvas(canvas, productType, width)
  const ctx = canvas.getContext('2d', { alpha: true })!
  ctx.imageSmoothingQuality = 'high'
  const { unit, crop, car, items } = placeChestLayer(canvas, layer, images, artUnitPct)
  ctx.drawImage(images.car, crop.minX, crop.minY, crop.w, crop.h, car.x, car.y, car.w, car.h)
  for (const text of layer.texts) drawFreeText(ctx, unit, text)
  drawCornerItems(ctx, unit, items)
}

export function measureChestLayer(layer: ChestLayer, images: ChestImages, productType: string): ChestShapes {
  const canvas = document.createElement('canvas')
  const artUnitPct = sizeChestCanvas(canvas, productType, MEASURE_WIDTH)
  const ctx = canvas.getContext('2d')!
  const { unit, car, items } = placeChestLayer(canvas, layer, images, artUnitPct)
  const layout = layoutCornerItems(ctx, unit, items)
  const normalize = (r: Rect): Rect => ({
    x: r.x / canvas.width,
    y: r.y / canvas.height,
    w: r.w / canvas.width,
    h: r.h / canvas.height,
  })
  const free = layer.texts.flatMap((text) => {
    const bounds = getFreeTextBounds(ctx, unit, text)
    if (!bounds) return []
    return [{ id: text.id, corner: false, rect: normalize({ x: bounds.left, y: bounds.top, w: bounds.width, h: bounds.height }) }]
  })
  return {
    car: normalize(car),
    logo: layout.logo && normalize(layout.logo),
    texts: [...layout.texts.map(({ layer: text, box }) => ({ id: text.id, corner: true, rect: normalize(box) })), ...free],
  }
}

async function renderChestLayer(layer: ChestLayer, productType: string, width?: number) {
  const images = await loadChestImages(layer.carUrl, layer.logo?.enabled ? layer.logo.src : null)
  const canvas = document.createElement('canvas')
  drawChestLayer(canvas, layer, images, productType, width)
  return canvas
}

export async function buildChestPrintPng(layer: ChestLayer, productType: string): Promise<Blob> {
  return canvasToBlob(await renderChestLayer(layer, productType), 'image/png')
}

export async function buildCutoutPng(carUrl: string): Promise<Blob> {
  const img = await loadImageElement(carUrl)
  const bounds = getCarAlphaBounds(img) ?? { minX: 0, minY: 0, w: img.naturalWidth, h: img.naturalHeight }
  const canvas = document.createElement('canvas')
  canvas.width = bounds.w
  canvas.height = bounds.h
  canvas
    .getContext('2d', { alpha: true })!
    .drawImage(img, bounds.minX, bounds.minY, bounds.w, bounds.h, 0, 0, bounds.w, bounds.h)
  return canvasToBlob(canvas, 'image/png')
}

async function drawChestMockup(frontBase: string, chestLayer: ChestLayer, productType: string, size: number) {
  const [baseImg, chest] = await Promise.all([
    loadImageElement(frontBase),
    renderChestLayer(chestLayer, productType, MOCKUP_WIDTH),
  ])
  const front = document.createElement('canvas')
  front.width = size
  front.height = size
  const ctx = front.getContext('2d', { alpha: false })!
  ctx.imageSmoothingQuality = 'high'
  const baseRect = letterbox(baseImg.naturalWidth, baseImg.naturalHeight, size)
  ctx.drawImage(baseImg, baseRect.x, baseRect.y, baseRect.w, baseRect.h)
  drawArtworkClipped(ctx, chest, printZoneRect(baseRect, getChestPrintZone(productType)), CENTERED)
  return front
}

export async function buildChestMockup(frontBase: string, chestLayer: ChestLayer, productType: string): Promise<Blob> {
  return canvasToBlob(await drawChestMockup(frontBase, chestLayer, productType, 1600), 'image/jpeg', 0.93)
}

export async function buildTwoSidedThumbnail({
  frontBase,
  chestLayer,
  back,
  productType,
  size = 1600,
}: {
  frontBase: string
  chestLayer: ChestLayer
  back: Parameters<typeof drawMockupCanvas>
  productType: string
  size?: number
}): Promise<Blob> {
  const garment = Math.round(size * 0.64)
  const [front, backCanvas] = await Promise.all([
    drawChestMockup(frontBase, chestLayer, productType, size),
    drawMockupCanvas(...back),
  ])

  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { alpha: false })!
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, size, size)
  ctx.globalCompositeOperation = 'multiply'
  const inset = Math.round(size * 0.03)
  ctx.drawImage(front, -inset, 0, garment, garment)
  ctx.drawImage(backCanvas, size - garment + inset, size - garment, garment, garment)
  return canvasToBlob(canvas, 'image/jpeg', 0.93)
}
