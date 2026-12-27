import type { PrintZoneCorner, PrintZoneCornerImage, TextLayer } from './types'
import {
  getArtworkRect,
  getMockupPrintZoneRect,
  letterboxRect,
  type Placement,
} from './placement'
import {
  COMPOSITE,
  CORNER_CLEAR_RADIUS_FR,
  cornerBadge,
  getMockupPrintZone,
  getPrintExportMultiplier,
  type PrintExportMultiplierOverrides,
} from './constants'

// ---------------------------------------------------------------------------
// Text layer helpers
// ---------------------------------------------------------------------------

export const DEFAULT_TEXT_FONT_SIZE_PCT = 0.08

export function createTextLayer(id: string, defaultFontFamily = 'Arial'): TextLayer {
  return {
    id,
    side: null,
    text: '',
    xPct: 0.5,
    yPct: 0.2,
    fontFamily: defaultFontFamily,
    fontSizePct: DEFAULT_TEXT_FONT_SIZE_PCT,
    bold: false,
    italic: false,
    underline: false,
    color: '#ffffff',
    shadow: 'black',
    visible: true,
    printZoneCorner: null,
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizeTextLayer(layer: any, fallbackId: string): TextLayer {
  const next = createTextLayer(fallbackId)
  const incomingColor =
    typeof layer?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(layer.color)
      ? layer.color
      : next.color
  if (!layer || typeof layer !== 'object') return next
  const layerRest = { ...layer } as Record<string, unknown>
  delete layerRest.alignY
  delete layerRest.printZoneTopRight
  const printZoneCorner = getPrintZoneCorner(layer.printZoneCorner)
    ?? (layer.printZoneTopRight === true ? 'top-right' : null)
  return {
    ...next,
    ...layerRest,
    id: typeof layer.id === 'string' ? layer.id : fallbackId,
    side: layer.side === 'front' || layer.side === 'back' ? layer.side : null,
    text: typeof layer.text === 'string'
      ? (layer.text === 'Add text' ? '' : layer.text)
      : next.text,
    xPct: typeof layer.xPct === 'number' ? layer.xPct : next.xPct,
    yPct: typeof layer.yPct === 'number' ? layer.yPct : next.yPct,
    fontFamily:
      typeof layer.fontFamily === 'string' && layer.fontFamily.trim()
        ? layer.fontFamily
        : next.fontFamily,
    fontSizePct: typeof layer.fontSizePct === 'number' ? layer.fontSizePct : next.fontSizePct,
    bold: !!layer.bold,
    italic: !!layer.italic,
    underline: !!layer.underline,
    color: incomingColor,
    shadow: ['off', 'black', 'white'].includes(layer.shadow) ? layer.shadow : next.shadow,
    visible: layer.visible !== false,
    printZoneCorner,
    printZonePreviousXPct:
      typeof layer.printZonePreviousXPct === 'number'
        ? clampTextPct(layer.printZonePreviousXPct)
        : undefined,
    printZonePreviousYPct:
      typeof layer.printZonePreviousYPct === 'number'
        ? clampTextPct(layer.printZonePreviousYPct)
        : undefined,
    printZonePreviousFontSizePct:
      typeof layer.printZonePreviousFontSizePct === 'number'
        ? clampTextFontSizePct(layer.printZonePreviousFontSizePct)
        : undefined,
  }
}

function getPrintZoneCorner(value: unknown): PrintZoneCorner | null {
  return value === 'top-left' ||
    value === 'top-right' ||
    value === 'bottom-left' ||
    value === 'bottom-right'
    ? value
    : null
}

export function createPrintZoneCornerImage(): PrintZoneCornerImage {
  return {
    enabled: false,
    src: null,
    presetId: null,
    side: null,
    corner: 'top-right',
    sizePct: 0.12,
  }
}

export function clampCornerImageSizePct(v: number) {
  return Math.min(0.35, Math.max(0.05, v))
}

export function allowedImageCorner(corner: PrintZoneCorner, presetId: string | null): PrintZoneCorner {
  if (!cornerBadge(presetId)) return corner
  return corner.endsWith('left') ? 'top-left' : 'top-right'
}

export function normalizePrintZoneCornerImage(value: unknown): PrintZoneCornerImage {
  const next = createPrintZoneCornerImage()
  if (!value || typeof value !== 'object') return next
  const image = value as Record<string, unknown>
  const rawPreset = image.presetId
  const presetId =
    typeof rawPreset === 'string' && rawPreset.trim() ? rawPreset.trim() : null
  const side = image.side === 'front' || image.side === 'back' ? image.side : null
  return {
    enabled: image.enabled === true,
    src: typeof image.src === 'string' && image.src ? image.src : null,
    presetId,
    side,
    corner: allowedImageCorner(getPrintZoneCorner(image.corner) ?? next.corner, presetId),
    sizePct: typeof image.sizePct === 'number' ? clampCornerImageSizePct(image.sizePct) : next.sizePct,
  }
}

export function clampTextPct(v: number) {
  return Math.min(1, Math.max(0, v))
}

export function clampTextFontSizePct(v: number) {
  return Math.min(0.25, Math.max(0.03, v))
}

export function clampCompositeZoom(v: number) {
  return Math.min(1.4, Math.max(0.7, v))
}

export function clampAdjust(v: number) {
  return Math.min(0.5, Math.max(-0.5, v))
}

export function clampCarScale(v: number) {
  return Math.min(1.3, Math.max(0.7, v))
}

function getTextFontPx(size: number, layer: TextLayer) {
  return Math.round(size * clampTextFontSizePct(layer.fontSizePct))
}

function applyTextLayerFont(ctx: CanvasRenderingContext2D, size: number, layer: TextLayer) {
  const px = getTextFontPx(size, layer)
  const italic = layer.italic ? 'italic ' : ''
  const weight = layer.bold ? '700 ' : '400 '
  const family = layer.fontFamily || 'Arial'
  ctx.font = `${italic}${weight}${px}px "${family}", sans-serif`
  return px
}

function getTextLayerHeight(ctx: CanvasRenderingContext2D, text: string, px: number) {
  const metrics = ctx.measureText(text)
  const ascent = metrics.actualBoundingBoxAscent || px * 0.75
  const descent = metrics.actualBoundingBoxDescent || px * 0.25
  return Math.max(1, ascent + descent)
}

function getTextLayerCenterY(ctx: CanvasRenderingContext2D, layer: TextLayer, textHeight: number) {
  const canvasHeight = Math.max(1, ctx.canvas.height)
  const minY = textHeight / 2
  const maxY = canvasHeight - textHeight / 2
  return minY + clampTextPct(layer.yPct) * Math.max(0, maxY - minY)
}

interface PrintZoneCornerAnchorOptions {
  productType?: string
  side: 'front' | 'back'
  placement: Placement
  mockupBaseNaturalWidth?: number | null
  mockupBaseNaturalHeight?: number | null
  sizeTitle?: string | null
}

export interface CornerAnchor {
  x: number
  y: number
  horizontal: 'left' | 'right'
  vertical: 'top' | 'bottom'
  printZoneWidth: number
  printZoneHeight: number
}

export function getPrintZoneCornerAnchor(
  canvasWidth: number,
  canvasHeight: number,
  corner: PrintZoneCorner | null,
  options?: PrintZoneCornerAnchorOptions,
): CornerAnchor | null {
  if (!corner) return null
  if (!options) return null
  const { mockupBaseNaturalWidth, mockupBaseNaturalHeight } = options
  if (!mockupBaseNaturalWidth || !mockupBaseNaturalHeight) return null
  if (mockupBaseNaturalWidth <= 0 || mockupBaseNaturalHeight <= 0) return null
  const baseRect = letterboxRect(mockupBaseNaturalWidth, mockupBaseNaturalHeight, 1)
  const zoneRect = getMockupPrintZoneRect(
    baseRect,
    getMockupPrintZone(options.productType, options.side, options.sizeTitle),
  )
  const artworkRect = getArtworkRect(zoneRect, canvasWidth / canvasHeight, options.placement)
  if (artworkRect.w <= 0 || artworkRect.h <= 0) return null
  const basePad = Math.min(zoneRect.w, zoneRect.h)
  const xPad = basePad * 0.05
  const yPad = basePad * 0.02
  const xPadLeft = xPad + basePad * 0.02
  const isLeft = corner.endsWith('left')
  const isTop = corner.startsWith('top')
  return {
    x: canvasWidth * (((isLeft ? zoneRect.x + xPadLeft : zoneRect.x + zoneRect.w - xPad) - artworkRect.x) / artworkRect.w),
    y: canvasHeight * (((isTop ? zoneRect.y + yPad : zoneRect.y + zoneRect.h - yPad) - artworkRect.y) / artworkRect.h),
    horizontal: isLeft ? 'left' as const : 'right' as const,
    vertical: isTop ? 'top' as const : 'bottom' as const,
    printZoneWidth: canvasWidth * (zoneRect.w / artworkRect.w),
    printZoneHeight: canvasHeight * (zoneRect.h / artworkRect.h),
  }
}

export function getPrintZoneCornerTextPosition(
  canvasWidth: number,
  canvasHeight: number,
  corner: PrintZoneCorner | null,
  options?: PrintZoneCornerAnchorOptions,
) {
  const anchor = getPrintZoneCornerAnchor(canvasWidth, canvasHeight, corner, options)
  if (!anchor) return null
  return {
    xPct: clampTextPct(anchor.x / Math.max(1, canvasWidth)),
    yPct: clampTextPct(anchor.y / Math.max(1, canvasHeight)),
  }
}

export function getCornerCanvasSize(width: number, height: number, options: PrintZoneCornerAnchorOptions) {
  const { mockupBaseNaturalWidth, mockupBaseNaturalHeight } = options
  if (!mockupBaseNaturalWidth || !mockupBaseNaturalHeight) return { width, height }
  const zone = getMockupPrintZoneRect(
    letterboxRect(mockupBaseNaturalWidth, mockupBaseNaturalHeight, 1),
    getMockupPrintZone(options.productType, options.side, options.sizeTitle),
  )
  const zoneAspect = zone.w / zone.h
  const cornerWidth = Math.round(Math.max(width, height * zoneAspect))
  return { width: cornerWidth, height: Math.round(cornerWidth / zoneAspect) }
}

function visibleText(layer: TextLayer) {
  return layer?.visible ? (layer.text || '').trim() : ''
}

interface TextPosition {
  x: number
  y: number
  align: 'left' | 'center' | 'right'
  baseline: 'top' | 'middle' | 'bottom' | 'alphabetic'
}

const UNDERLINE_OFFSET = { top: 0.92, middle: 0.4, bottom: -0.08, alphabetic: 0.12 }

function paintText(ctx: CanvasRenderingContext2D, size: number, layer: TextLayer, position: TextPosition) {
  const text = visibleText(layer)
  const { x, y, align, baseline } = position
  const px = applyTextLayerFont(ctx, size, layer)
  ctx.textAlign = align
  ctx.textBaseline = baseline
  ctx.fillStyle = layer.color || '#ffffff'
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = 0
  if (layer.shadow === 'black' || layer.shadow === 'white') {
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.lineWidth = Math.max(2, Math.round(px * 0.16))
    ctx.strokeStyle = layer.shadow === 'black' ? '#000000' : '#ffffff'
    ctx.strokeText(text, x, y)
  }
  ctx.fillText(text, x, y)
  if (layer.underline) {
    const width = ctx.measureText(text).width
    const lineY = y + px * UNDERLINE_OFFSET[baseline]
    const left = align === 'left' ? x : align === 'right' ? x - width : x - width / 2
    ctx.strokeStyle = layer.color || '#ffffff'
    ctx.lineWidth = Math.max(1, Math.round(px * 0.05))
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(left, lineY)
    ctx.lineTo(left + width, lineY)
    ctx.stroke()
  }
}

export function drawFreeText(ctx: CanvasRenderingContext2D, size: number, layer: TextLayer) {
  const text = visibleText(layer)
  if (!text || layer.printZoneCorner) return
  ctx.save()
  const px = applyTextLayerFont(ctx, size, layer)
  paintText(ctx, size, layer, {
    x: clampTextPct(layer.xPct) * ctx.canvas.width,
    y: getTextLayerCenterY(ctx, layer, getTextLayerHeight(ctx, text, px)),
    align: 'center',
    baseline: 'middle',
  })
  ctx.restore()
}

export function getFreeTextBounds(ctx: CanvasRenderingContext2D, size: number, layer: TextLayer) {
  const text = visibleText(layer)
  if (!text || layer.printZoneCorner) return null
  const px = applyTextLayerFont(ctx, size, layer)
  const width = Math.max(ctx.measureText(text).width, px * 0.5)
  const height = getTextLayerHeight(ctx, text, px)
  return {
    left: clampTextPct(layer.xPct) * ctx.canvas.width - width / 2,
    top: getTextLayerCenterY(ctx, layer, height) - height / 2,
    width,
    height,
  }
}

interface CornerBox {
  x: number
  y: number
  w: number
  h: number
}

interface CornerLayout {
  logo: CornerBox | null
  texts: Array<{ layer: TextLayer; box: CornerBox; position: TextPosition }>
}

interface CornerItems {
  layers: TextLayer[]
  logo: PrintZoneCornerImage | null | undefined
  logoElement: HTMLImageElement | null | undefined
  anchorFor: (corner: PrintZoneCorner) => CornerAnchor | null
}

const PRINT_ZONE_CORNERS: PrintZoneCorner[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right']
const STACK_GAP = 0.5

function cornerLogoSize(image: HTMLImageElement, sizePct: number, anchor: CornerAnchor) {
  const naturalW = image.naturalWidth || image.width
  const naturalH = image.naturalHeight || image.height
  if (naturalW <= 0 || naturalH <= 0) return null
  const pct = clampCornerImageSizePct(sizePct)
  const scale = Math.min((anchor.printZoneWidth * pct) / naturalW, (anchor.printZoneHeight * pct) / naturalH)
  return { w: naturalW * scale, h: naturalH * scale }
}

export function layoutCornerItems(
  ctx: CanvasRenderingContext2D,
  size: number,
  { layers, logo, logoElement, anchorFor }: CornerItems,
): CornerLayout {
  const layout: CornerLayout = { logo: null, texts: [] }
  for (const corner of PRINT_ZONE_CORNERS) {
    const texts = layers.filter((layer) => layer.printZoneCorner === corner && visibleText(layer))
    const showsLogo = !!logo?.enabled && !!logo.src && !!logoElement && logo.corner === corner
    if (texts.length === 0 && !showsLogo) continue
    const anchor = anchorFor(corner)
    if (!anchor) continue
    const { horizontal, vertical } = anchor
    const logoSize = showsLogo ? cornerLogoSize(logoElement!, logo!.sizePct, anchor) : null

    const lines = texts.map((layer) => {
      ctx.save()
      ctx.textBaseline = 'alphabetic'
      const px = applyTextLayerFont(ctx, size, layer)
      const metrics = ctx.measureText(visibleText(layer))
      const ascent = metrics.actualBoundingBoxAscent || px * 0.75
      const height = getTextLayerHeight(ctx, visibleText(layer), px)
      ctx.restore()
      return { layer, px, ascent, w: Math.max(metrics.width, px * 0.5), h: height }
    })
    const blockW = Math.max(logoSize?.w ?? 0, ...lines.map((line) => line.w))
    const gapBefore = (index: number) => (index > 0 || logoSize ? lines[index].px * STACK_GAP : 0)
    const blockH = lines.reduce((sum, line, index) => sum + gapBefore(index) + line.h, logoSize?.h ?? 0)
    const blockX = horizontal === 'left' ? anchor.x : anchor.x - blockW
    const xFor = (w: number) => {
      if (logoSize) return blockX + (blockW - w) / 2
      return horizontal === 'left' ? blockX : blockX + blockW - w
    }

    let y = vertical === 'top' ? anchor.y : anchor.y - blockH
    if (logoSize) {
      layout.logo = { x: xFor(logoSize.w), y, ...logoSize }
      y += logoSize.h
    }
    if (!logoSize && lines.length === 1) {
      const [line] = lines
      layout.texts.push({
        layer: line.layer,
        box: { x: xFor(line.w), y, w: line.w, h: line.h },
        position: { x: anchor.x, y: anchor.y, align: horizontal, baseline: vertical },
      })
      continue
    }
    lines.forEach((line, index) => {
      y += gapBefore(index)
      const x = xFor(line.w)
      layout.texts.push({
        layer: line.layer,
        box: { x, y, w: line.w, h: line.h },
        position: { x: x + line.w / 2, y: y + line.ascent, align: 'center', baseline: 'alphabetic' },
      })
      y += line.h
    })
  }
  return layout
}

export function drawCornerItems(ctx: CanvasRenderingContext2D, size: number, items: CornerItems) {
  const { logo, texts } = layoutCornerItems(ctx, size, items)
  ctx.save()
  if (logo) ctx.drawImage(items.logoElement!, logo.x, logo.y, logo.w, logo.h)
  for (const { layer, position } of texts) paintText(ctx, size, layer, position)
  ctx.restore()
}

export function getLayerId() {
  return `text-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

// ---------------------------------------------------------------------------
// Image I/O
// ---------------------------------------------------------------------------

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

export async function flattenToWhite(
  src: string,
  quality: number = 0.95,
): Promise<string> {
  const img = await loadImageElement(src)
  const c = document.createElement('canvas')
  c.width = img.naturalWidth
  c.height = img.naturalHeight
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(img, 0, 0)
  return c.toDataURL('image/jpeg', quality)
}

export async function removeWhiteBackground(src: string, generationId?: string | null): Promise<string> {
  let body: string
  if (src.startsWith('http://') || src.startsWith('https://')) {
    body = JSON.stringify(generationId ? { imageUrl: src, generationId } : { imageUrl: src })
  } else if (src.startsWith('data:')) {
    body = JSON.stringify({ imageBase64: src })
  } else {
    const blob = await fetch(src).then((r) => r.blob())
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const fr = new FileReader()
      fr.onload = () => resolve(fr.result as string)
      fr.onerror = reject
      fr.readAsDataURL(blob)
    })
    body = JSON.stringify({ imageBase64: dataUrl })
  }

  const res = await fetch('/api/approve-transparent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  })

  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(err.error || `Background removal failed (${res.status})`)
  }

  const blob = await res.blob()
  return new Promise<string>((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(fr.result as string)
    fr.onerror = reject
    fr.readAsDataURL(blob)
  })
}

export function compressImageDataUrl(
  dataUrl: string,
  { maxDim = 2048, quality = 0.82 } = {}
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      let { naturalWidth: w, naturalHeight: h } = img
      if (w > maxDim || h > maxDim) {
        const scale = maxDim / Math.max(w, h)
        w = Math.round(w * scale)
        h = Math.round(h * scale)
      }
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, w, h)
      resolve(canvas.toDataURL('image/jpeg', quality))
    }
    img.onerror = () => reject(new Error('Failed to load image for compression'))
    img.src = dataUrl
  })
}

// ---------------------------------------------------------------------------
// Canvas composite helpers
// ---------------------------------------------------------------------------

function stripOutsideCircleDarkCorners(ctx: CanvasRenderingContext2D, size: number) {
  const img = ctx.getImageData(0, 0, size, size)
  const d = img.data
  const cx = size / 2
  const cy = size / 2
  const R = Math.min(size, size) * CORNER_CLEAR_RADIUS_FR
  const R2 = R * R

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx
      const dy = y - cy
      if (dx * dx + dy * dy <= R2) continue
      const i = (y * size + x) * 4
      if (d[i + 3] === 0) continue
      if (d[i] < 28 && d[i + 1] < 28 && d[i + 2] < 28) {
        d[i + 3] = 0
      }
    }
  }
  ctx.putImageData(img, 0, 0)
}

type PixelBounds = { minX: number; minY: number; w: number; h: number }

function cachedImageBounds(
  cache: WeakMap<HTMLImageElement, { src: string; bounds: PixelBounds | null }>,
  img: HTMLImageElement,
  scan: (img: HTMLImageElement) => PixelBounds | null,
) {
  const hit = cache.get(img)
  if (hit && hit.src === img.src) return hit.bounds
  const bounds = scan(img)
  if (img.naturalWidth && img.naturalHeight) cache.set(img, { src: img.src, bounds })
  return bounds
}

const carAlphaBoundsCache = new WeakMap<HTMLImageElement, { src: string; bounds: PixelBounds | null }>()
const backgroundArtworkBoundsCache = new WeakMap<HTMLImageElement, { src: string; bounds: PixelBounds | null }>()

export function getCarAlphaBounds(img: HTMLImageElement) {
  return cachedImageBounds(carAlphaBoundsCache, img, scanCarAlphaBounds)
}

export function getBackgroundArtworkBounds(img: HTMLImageElement) {
  return cachedImageBounds(backgroundArtworkBoundsCache, img, scanBackgroundArtworkBounds)
}

function scanCarAlphaBounds(img: HTMLImageElement): PixelBounds | null {
  const w = img.naturalWidth
  const h = img.naturalHeight
  if (!w || !h) return null
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const x = c.getContext('2d', { willReadFrequently: true })!
  x.drawImage(img, 0, 0)
  const id = x.getImageData(0, 0, w, h).data
  const threshold = 12
  let minX = w
  let minY = h
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < h; y++) {
    for (let x_ = 0; x_ < w; x_++) {
      if (id[(y * w + x_) * 4 + 3] > threshold) {
        if (x_ < minX) minX = x_
        if (x_ > maxX) maxX = x_
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return null
  const bw = maxX - minX + 1
  const bh = maxY - minY + 1
  return { minX, minY, w: bw, h: bh }
}

function scanBackgroundArtworkBounds(img: HTMLImageElement): PixelBounds | null {
  const w = img.naturalWidth
  const h = img.naturalHeight
  if (!w || !h) return null
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const x = c.getContext('2d', { willReadFrequently: true })!
  x.drawImage(img, 0, 0)
  const id = x.getImageData(0, 0, w, h).data

  let minX = w
  let minY = h
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < h; y++) {
    for (let x_ = 0; x_ < w; x_++) {
      const i = (y * w + x_) * 4
      const a = id[i + 3]
      if (a < 8) continue
      const r = id[i]
      const g = id[i + 1]
      const b = id[i + 2]
      const isNearWhite = r > 245 && g > 245 && b > 245
      if (isNearWhite) continue
      if (x_ < minX) minX = x_
      if (x_ > maxX) maxX = x_
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  if (maxX < 0) return null
  return { minX, minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

interface CompositeOpts {
  keepBackgroundDarks?: boolean
  cropBackgroundToArtwork?: boolean
  carOffsetXPct?: number
  carOffsetYPct?: number
  carScale?: number
  textLayers?: TextLayer[]
  compositionZoom?: number
  bgScale?: number
}

export function clampBgScale(v: number) {
  return Math.min(1.2, Math.max(0.8, v))
}

interface CompositeLayoutOpts {
  cropBackgroundToArtwork?: boolean
  carOffsetXPct?: number
  carOffsetYPct?: number
  carScale?: number
  compositionZoom?: number
  bgScale?: number
}

export function getCompositeLayout(
  size: number,
  bgImg: HTMLImageElement | null,
  carImg: HTMLImageElement,
  opts: CompositeLayoutOpts = {},
) {
  const {
    cropBackgroundToArtwork = false,
    carOffsetXPct = 0,
    carOffsetYPct = 0,
    carScale: carScaleVal = 1,
    compositionZoom = 1,
    bgScale: bgScaleVal = 1,
  } = opts
  const safeCompositionZoom = clampCompositeZoom(compositionZoom)
  const safeBgScale = clampBgScale(bgScaleVal)
  const center = size / 2
  const baseBgW = size * COMPOSITE.bgWidthPct
  const omitBackground = !bgImg
  const bgBounds =
    !omitBackground && cropBackgroundToArtwork ? getBackgroundArtworkBounds(bgImg!) : null
  const srcW = omitBackground ? 1 : bgBounds ? bgBounds.w : bgImg!.naturalWidth
  const srcH = omitBackground ? 1 : bgBounds ? bgBounds.h : bgImg!.naturalHeight
  const baseBgH = (srcH / srcW) * baseBgW
  const baseBgX = (size - baseBgW) / 2
  const baseBgY = size * COMPOSITE.bgTopPct
  const composedBgW = baseBgW * safeCompositionZoom
  const composedBgH = baseBgH * safeCompositionZoom
  const composedBgX = center + (baseBgX - center) * safeCompositionZoom
  const composedBgY = center + (baseBgY - center) * safeCompositionZoom
  const bgW = composedBgW * safeBgScale
  const bgH = composedBgH * safeBgScale
  const bgX = composedBgX + (composedBgW - bgW) / 2
  const bgY = composedBgY
  const lift = size * COMPOSITE.carLiftPct
  const carOffsetX = size * carOffsetXPct
  const carOffsetY = size * carOffsetYPct
  const safeCarScale = Math.min(1.6, Math.max(0.4, carScaleVal))
  const baseCarW = baseBgW * safeCarScale
  const baseCarX = (size - baseCarW) / 2 + carOffsetX
  let carX = baseCarX
  let carY = 0
  let carW = baseCarW
  let carH = 0
  let carDrawSource: { minX: number; minY: number; sw: number; sh: number } | null = null
  const bounds = getCarAlphaBounds(carImg)
  const computeBaseCarY = (baseCarH: number) =>
    omitBackground
      ? (size - baseCarH) / 2 + carOffsetY
      : Math.max(0, size - baseCarH - lift) + carOffsetY
  if (bounds) {
    const { minX, minY, w: sw, h: sh } = bounds
    const baseCarH = (sh / sw) * baseCarW
    const baseCarY = computeBaseCarY(baseCarH)
    carW = baseCarW * safeCompositionZoom
    carH = baseCarH * safeCompositionZoom
    carX = center + (baseCarX - center) * safeCompositionZoom
    carY = center + (baseCarY - center) * safeCompositionZoom
    carDrawSource = { minX, minY, sw, sh }
  } else {
    const baseCarH = (carImg.naturalHeight / carImg.naturalWidth) * baseCarW
    const baseCarY = computeBaseCarY(baseCarH)
    carW = baseCarW * safeCompositionZoom
    carH = baseCarH * safeCompositionZoom
    carX = center + (baseCarX - center) * safeCompositionZoom
    carY = center + (baseCarY - center) * safeCompositionZoom
  }
  return {
    bg: { x: bgX, y: bgY, w: bgW, h: bgH },
    hasBackground: !omitBackground,
    bgBounds,
    car: { x: carX, y: carY, w: carW, h: carH },
    carDrawSource,
  }
}

export function drawCompositeContent(
  ctx: CanvasRenderingContext2D,
  size: number,
  bgImg: HTMLImageElement | null,
  carImg: HTMLImageElement,
  opts: CompositeOpts = {}
) {
  const {
    keepBackgroundDarks = false,
    cropBackgroundToArtwork = false,
    carOffsetXPct = 0,
    carOffsetYPct = 0,
    carScale: carScaleVal = 1,
    textLayers: layers = [],
    compositionZoom = 1,
    bgScale: bgScaleVal = 1,
  } = opts
  const layout = getCompositeLayout(size, bgImg, carImg, {
    cropBackgroundToArtwork,
    carOffsetXPct,
    carOffsetYPct,
    carScale: carScaleVal,
    compositionZoom,
    bgScale: bgScaleVal,
  })
  const omitBackground = !bgImg
  const { bgBounds, carDrawSource } = layout
  const { x: bgX, y: bgY, w: bgW, h: bgH } = layout.bg
  const { x: carX, y: carY, w: carW, h: carH } = layout.car
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  if (!omitBackground) {
    if (bgBounds) {
      ctx.drawImage(bgImg!, bgBounds.minX, bgBounds.minY, bgBounds.w, bgBounds.h, bgX, bgY, bgW, bgH)
    } else {
      ctx.drawImage(bgImg!, bgX, bgY, bgW, bgH)
    }
    if (!keepBackgroundDarks) stripOutsideCircleDarkCorners(ctx, size)
  }
  if (carDrawSource) {
    const { minX, minY, sw, sh } = carDrawSource
    ctx.drawImage(carImg, minX, minY, sw, sh, carX, carY, carW, carH)
  } else {
    ctx.drawImage(carImg, carX, carY, carW, carH)
  }
  for (const layer of layers) drawFreeText(ctx, size, layer)
}

export function readFileAsDataUrl(file: File, onDone: (result: string) => void) {
  const reader = new FileReader()
  reader.onload = (ev) => onDone(ev.target!.result as string)
  reader.readAsDataURL(file)
}

export async function fetchUrlAsDataUrl(url: string): Promise<string> {
  const trimmed = url.trim()
  if (!trimmed) throw new Error('Enter an image URL')
  if (trimmed.startsWith('data:image/')) return trimmed
  if (!/^https:\/\//i.test(trimmed)) throw new Error('URL must start with https://')

  const proxyUrl = `/api/fetch-image?url=${encodeURIComponent(trimmed)}`
  const res = await fetch(proxyUrl)
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error(
      typeof err.error === 'string' ? err.error : `Failed to fetch image (${res.status})`,
    )
  }
  const blob = await res.blob()
  if (!blob.type.startsWith('image/')) {
    throw new Error('URL did not return an image')
  }
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(fr.result as string)
    fr.onerror = () => reject(new Error('Failed to read image'))
    fr.readAsDataURL(blob)
  })
}

export function joinNotes(base: string, extra: string) {
  const a = typeof base === 'string' ? base.trim() : ''
  const b = typeof extra === 'string' ? extra.trim() : ''
  return [a, b].filter(Boolean).join('\n\n')
}

function withPrintExportMultiplier(
  placement: Placement,
  productType: string | undefined,
  side: 'front' | 'back',
  overrides?: PrintExportMultiplierOverrides | null,
): Placement {
  const m = getPrintExportMultiplier(productType, side, overrides)
  return { ...placement, scale: placement.scale * m }
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not create image'))),
      type,
      quality,
    )
  })
}

export async function drawMockupCanvas(
  baseSrc: string,
  artworkSrc: string,
  placement: Placement,
  productType?: string,
  side: 'front' | 'back' = 'front',
  cornersSrc?: string | null,
  sizeTitle?: string | null,
  size = 1600,
): Promise<HTMLCanvasElement> {
  const { getMockupPrintZone } = await import('./constants')
  const { letterbox, printZoneRect, drawArtworkClipped } = await import('./canvas')
  const zone = getMockupPrintZone(productType, side, sizeTitle)

  const [baseImg, artImg, cornersImg] = await Promise.all([
    loadImageElement(baseSrc),
    loadImageElement(artworkSrc),
    cornersSrc ? loadImageElement(cornersSrc) : Promise.resolve(null),
  ])

  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d', { alpha: false })!
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#181818'
  ctx.fillRect(0, 0, size, size)

  const baseRect = letterbox(baseImg.naturalWidth, baseImg.naturalHeight, size)
  ctx.drawImage(baseImg, baseRect.x, baseRect.y, baseRect.w, baseRect.h)

  const pzr = printZoneRect(baseRect, zone)
  drawArtworkClipped(ctx, artImg, pzr, placement)
  if (cornersImg) {
    drawArtworkClipped(ctx, cornersImg, pzr, { xPct: 0.5, yPct: 0.5, scale: 1 })
  }
  return canvas
}

/**
 * Render the cart preview at twice the maximum dialog width for high-DPI screens.
 */
export async function buildMockupThumbnail(...args: Parameters<typeof drawMockupCanvas>): Promise<Blob> {
  return canvasToBlob(await drawMockupCanvas(...args), 'image/jpeg', 0.93)
}

export async function buildPrintAreaPng(
  artworkSrc: string,
  placement: Placement,
  productType?: string,
  side: 'front' | 'back' = 'front',
  printMultiplierOverrides?: PrintExportMultiplierOverrides | null,
  cornersSrc?: string | null,
  sizeTitle?: string | null,
): Promise<Blob> {
  const { getPrintAreaSize, MUG_FACE_ASPECT } = await import('./constants')
  const { getArtworkRect } = await import('./placement')
  const { width: paW, height: paH } = getPrintAreaSize(productType, side, sizeTitle)
  const isMug = productType === 'mug'
  const faceW = paW * getPrintExportMultiplier(productType, side, printMultiplierOverrides)
  const faceH = faceW / MUG_FACE_ASPECT
  const printAreaRect = isMug
    ? { x: (paW - faceW) / 2, y: (paH - faceH) / 2, w: faceW, h: faceH }
    : { x: 0, y: 0, w: paW, h: paH }
  const placeFor = (p: Placement) =>
    isMug ? p : withPrintExportMultiplier(p, productType, side, printMultiplierOverrides)

  const [img, cornersImg] = await Promise.all([
    loadImageElement(artworkSrc),
    cornersSrc ? loadImageElement(cornersSrc) : Promise.resolve(null),
  ])

  const canvas = document.createElement('canvas')
  canvas.width = paW
  canvas.height = paH
  const ctx = canvas.getContext('2d', { alpha: true })!
  ctx.clearRect(0, 0, paW, paH)
  if (isMug) {
    ctx.beginPath()
    ctx.rect(printAreaRect.x, printAreaRect.y, printAreaRect.w, printAreaRect.h)
    ctx.clip()
  }

  const aspect = img.naturalWidth / img.naturalHeight
  const art = getArtworkRect(printAreaRect, aspect, placeFor(placement))
  ctx.drawImage(img, art.x, art.y, art.w, art.h)

  if (cornersImg) {
    const cornersAspect = cornersImg.naturalWidth / cornersImg.naturalHeight
    const cornersRect = getArtworkRect(
      printAreaRect,
      cornersAspect,
      placeFor({ xPct: 0.5, yPct: 0.5, scale: 1 }),
    )
    ctx.drawImage(cornersImg, cornersRect.x, cornersRect.y, cornersRect.w, cornersRect.h)
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not create PNG'))),
      'image/png',
      1
    )
  })
}

export async function encodeJpeg(src: string, maxSide = 1600): Promise<Blob> {
  const img = await loadImageElement(src)
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
  const ctx = canvas.getContext('2d', { alpha: false })!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not encode image'))),
      'image/jpeg',
      0.88
    )
  })
}
