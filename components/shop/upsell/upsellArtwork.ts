import {
  buildMockupThumbnail,
  buildPrintAreaPng,
  loadImageElement,
} from '@/components/shop/customizer/helpers'
import { getBlankMockupImage } from '@/components/shop/customizer/constants'
import { directUpload } from '@/lib/uploads/directUpload'

const CENTERED = { xPct: 0.5, yPct: 0.5, scale: 1 }
const SCAN_SIZE = 256
const trimmedCache = new Map<string, Promise<string>>()

function alphaBounds(img: HTMLImageElement) {
  const ratio = Math.min(1, SCAN_SIZE / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * ratio))
  const h = Math.max(1, Math.round(img.naturalHeight * ratio))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, w, h)
  const { data } = ctx.getImageData(0, 0, w, h)
  let minX = w
  let minY = h
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 8) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight }
  const pad = 1
  const x = Math.max(0, (minX - pad) / ratio)
  const y = Math.max(0, (minY - pad) / ratio)
  return {
    x,
    y,
    w: Math.min(img.naturalWidth, (maxX + 1 + pad) / ratio) - x,
    h: Math.min(img.naturalHeight, (maxY + 1 + pad) / ratio) - y,
  }
}

async function trimToContent(src: string): Promise<string> {
  const img = await loadImageElement(src)
  const box = alphaBounds(img)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(box.w)
  canvas.height = Math.round(box.h)
  canvas.getContext('2d')!.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}

export function trimmedArtwork(src: string): Promise<string> {
  let pending = trimmedCache.get(src)
  if (!pending) {
    pending = trimToContent(src)
    pending.catch(() => trimmedCache.delete(src))
    trimmedCache.set(src, pending)
  }
  return pending
}

function blankFor(productType: string, color: string, size: string) {
  return getBlankMockupImage(productType, color, 'front', size)
}

export async function renderMockup(
  productType: string,
  color: string,
  size: string,
  artworkSrc: string,
): Promise<Blob> {
  const blank = blankFor(productType, color, size)
  if (!blank) throw new Error(`No mockup for ${productType}`)
  return buildMockupThumbnail(blank, artworkSrc, CENTERED, productType, 'front', null, size)
}

export function renderPrintFile(productType: string, artworkSrc: string): Promise<Blob> {
  return buildPrintAreaPng(artworkSrc, CENTERED, productType, 'front')
}

export async function uploadAsset(kind: 'print' | 'thumbnail', blob: Blob): Promise<string> {
  const target = await directUpload(
    '/api/uploads',
    { kind },
    blob,
    kind === 'thumbnail' ? 'image/jpeg' : 'image/png',
  )
  const url = target.ref ?? target.publicUrl
  if (!url) throw new Error('Upload returned no URL')
  return url
}
