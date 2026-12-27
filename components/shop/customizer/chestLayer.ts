import { getChestPrintZone } from './constants'
import { drawArtworkClipped, letterbox, printZoneRect } from './canvas'
import {
  canvasToBlob,
  drawCornerItems,
  drawFreeText,
  drawMockupCanvas,
  getCarAlphaBounds,
  loadImageElement,
  type CornerAnchor,
} from './helpers'
import type { PrintZoneCorner, PrintZoneCornerImage, TextLayer } from './types'

export type ChestCorner = Extract<PrintZoneCorner, 'top-left' | 'top-right'>

export interface ChestLayer {
  carUrl: string
  corner: ChestCorner
  sizePct: number
  logo: PrintZoneCornerImage | null
  texts: TextLayer[]
}

export const CHEST_SIZE_RANGE = { min: 0.3, max: 0.6, initial: 0.5 }
export const DEFAULT_CHEST_CORNER: ChestCorner = 'top-right'

const EDGE_MARGIN_PCT = 0.03
const PREVIEW_WIDTH = 2000
const CENTERED = { xPct: 0.5, yPct: 0.5, scale: 1 }

export function clampChestSizePct(value: number) {
  return Math.min(CHEST_SIZE_RANGE.max, Math.max(CHEST_SIZE_RANGE.min, value))
}

export function freeLogoCorner(corner: PrintZoneCorner, taken: ChestCorner): PrintZoneCorner {
  if (corner !== taken) return corner
  return taken === 'top-left' ? 'top-right' : 'top-left'
}

function cornerPosition(corner: PrintZoneCorner, canvas: HTMLCanvasElement, w: number, h: number) {
  const margin = canvas.width * EDGE_MARGIN_PCT
  return {
    x: corner.endsWith('left') ? margin : canvas.width - margin - w,
    y: corner.startsWith('top') ? margin : canvas.height - margin - h,
  }
}

async function renderChestLayer(layer: ChestLayer, productType: string, width?: number) {
  const zone = getChestPrintZone(productType)
  const logoSrc = layer.logo?.enabled ? layer.logo.src : null
  const [carImg, logoImg] = await Promise.all([
    loadImageElement(layer.carUrl),
    logoSrc ? loadImageElement(logoSrc) : Promise.resolve(null),
  ])
  const canvas = document.createElement('canvas')
  canvas.width = width ?? zone.printWidth
  canvas.height = Math.round(canvas.width * (zone.printHeight / zone.printWidth))
  const ctx = canvas.getContext('2d', { alpha: true })!
  ctx.imageSmoothingQuality = 'high'

  const bounds = getCarAlphaBounds(carImg) ?? {
    minX: 0,
    minY: 0,
    w: carImg.naturalWidth,
    h: carImg.naturalHeight,
  }
  const carW = canvas.width * zone.artUnitPct * clampChestSizePct(layer.sizePct)
  const carH = carW * (bounds.h / bounds.w)
  const car = cornerPosition(layer.corner, canvas, carW, carH)
  ctx.drawImage(carImg, bounds.minX, bounds.minY, bounds.w, bounds.h, car.x, car.y, carW, carH)

  const unit = canvas.width * zone.artUnitPct
  for (const text of layer.texts) drawFreeText(ctx, unit, text)
  drawCornerItems(ctx, unit, {
    layers: layer.texts,
    logo: layer.logo,
    logoElement: logoImg,
    anchorFor: (corner): CornerAnchor => ({
      ...cornerPosition(corner, canvas, 0, 0),
      horizontal: corner.endsWith('left') ? 'left' : 'right',
      vertical: corner.startsWith('top') ? 'top' : 'bottom',
      printZoneWidth: unit,
      printZoneHeight: unit,
    }),
  })
  return canvas
}

export async function buildChestPreview(layer: ChestLayer, productType: string): Promise<string> {
  return (await renderChestLayer(layer, productType, PREVIEW_WIDTH)).toDataURL('image/png')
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
    renderChestLayer(chestLayer, productType, PREVIEW_WIDTH),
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
