import { rotatedBounds } from '@/lib/shop/carRotation'
import { getCarAlphaBounds, loadImageElement } from './helpers'
import type { Rect } from './placement'

interface CarCrop {
  minX: number
  minY: number
  w: number
  h: number
  rotation: number
}

const ALPHA_THRESHOLD = 12
const outlineCache = new WeakMap<HTMLImageElement, { src: string; points: number[] }>()

function carOutline(img: HTMLImageElement) {
  const hit = outlineCache.get(img)
  if (hit && hit.src === img.src) return hit.points
  const { naturalWidth: w, naturalHeight: h } = img
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0)
  const { data } = ctx.getImageData(0, 0, w, h)
  const points: number[] = []
  for (let y = 0; y < h; y++) {
    let left = 0
    while (left < w && data[(y * w + left) * 4 + 3] <= ALPHA_THRESHOLD) left++
    if (left === w) continue
    let right = w - 1
    while (data[(y * w + right) * 4 + 3] <= ALPHA_THRESHOLD) right--
    points.push(left, y, right + 1, y, left, y + 1, right + 1, y + 1)
  }
  outlineCache.set(img, { src: img.src, points })
  return points
}

export function getCarCrop(img: HTMLImageElement, rotation = 0): CarCrop {
  const bounds = getCarAlphaBounds(img)
  if (!bounds) return { minX: 0, minY: 0, w: img.naturalWidth, h: img.naturalHeight, rotation: 0 }
  if (!rotation) return { ...bounds, rotation: 0 }
  return { ...rotatedBounds(carOutline(img), rotation), rotation }
}

export function drawCar(ctx: CanvasRenderingContext2D, img: HTMLImageElement, crop: CarCrop, rect: Rect) {
  if (!crop.rotation) {
    ctx.drawImage(img, crop.minX, crop.minY, crop.w, crop.h, rect.x, rect.y, rect.w, rect.h)
    return
  }
  ctx.save()
  ctx.translate(rect.x, rect.y)
  ctx.scale(rect.w / crop.w, rect.h / crop.h)
  ctx.translate(-crop.minX, -crop.minY)
  ctx.rotate((crop.rotation * Math.PI) / 180)
  ctx.drawImage(img, 0, 0)
  ctx.restore()
}

export async function rotatedCarUrl(carUrl: string, rotation: number): Promise<string> {
  if (!rotation) return carUrl
  const img = await loadImageElement(carUrl)
  const crop = getCarCrop(img, rotation)
  const { naturalWidth, naturalHeight } = img
  const grow = Math.max(1, crop.w / naturalWidth, crop.h / naturalHeight)
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(naturalWidth * grow)
  canvas.height = Math.ceil(naturalHeight * grow)
  const ctx = canvas.getContext('2d', { alpha: true })!
  ctx.imageSmoothingQuality = 'high'
  drawCar(ctx, img, crop, {
    x: (canvas.width - crop.w) / 2,
    y: (canvas.height - crop.h) / 2,
    w: crop.w,
    h: crop.h,
  })
  return canvas.toDataURL('image/png')
}
