import type { Rect } from './placement'
import type { PrintZoneCorner } from './types'

export type GestureKind = 'car' | 'background' | 'artwork' | 'text' | 'logo'

export interface GestureTarget {
  id: string
  kind: GestureKind
  label: string
  ariaLabel: string
  canDrag: boolean
  canScale: boolean
  inCorner?: boolean
}

export interface GestureShape {
  id: string
  rect: Rect
  frame: 'overlay' | 'corners'
}

export interface GestureFrames {
  overlay: Rect
  corners: Rect
  zone: Rect
}

export interface GestureDelta {
  art: number
  zone: number
  zoneX: number
}

export interface GestureSession {
  drag: (delta: GestureDelta) => void
  scale: (factor: number) => void
}

export interface CornerControls {
  corner: PrintZoneCorner
  options: Array<{ value: PrintZoneCorner; label: string }>
  move: (corner: PrintZoneCorner) => void
  resize: (direction: 1 | -1) => void
}

export interface TiltControls {
  degrees: number
  autoDegrees: number
  set: (degrees: number) => void
}

export interface MockupGestureController {
  targets: (side: 'front' | 'back') => GestureTarget[]
  shapes: (side: 'front' | 'back') => GestureShape[]
  begin: (id: string) => GestureSession | null
  reset: (id: string) => void
  select: (id: string | null) => void
  cornerControls: (id: string) => CornerControls | null
  tiltControls: (id: string) => TiltControls | null
}

export const ARTWORK_TARGET_ID = 'artwork'
export const CAR_TARGET_ID = 'car'
export const BACKGROUND_TARGET_ID = 'background'
export const LOGO_TARGET_ID = 'logo'
export const SMALL_CAR_TARGET_ID = 'small-car'

const LARGE_TARGET_IDS = [ARTWORK_TARGET_ID, BACKGROUND_TARGET_ID, CAR_TARGET_ID]

export function textTargetId(layerId: string) {
  return `text:${layerId}`
}

export function layerIdFromTargetId(id: string | null) {
  return id && id.startsWith('text:') ? id.slice(5) : null
}

export function pointerDistance(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export function pinchFactor(startDistance: number, distance: number) {
  if (!(startDistance > 0) || !(distance > 0)) return 1
  return distance / startDistance
}

export function scaleWithin(start: number, factor: number, min: number, max: number) {
  const next = start * (Number.isFinite(factor) && factor > 0 ? factor : 1)
  return Math.min(max, Math.max(min, next))
}

export function offsetWithin(start: number, delta: number, min: number, max: number) {
  const next = start + (Number.isFinite(delta) ? delta : 0)
  return Math.min(max, Math.max(min, next))
}

export function cornerAfterDrag(start: PrintZoneCorner, dx: number, dy: number): PrintZoneCorner {
  const x = (start.endsWith('left') ? 0.3 : 0.7) + dx
  const y = (start.startsWith('top') ? 0.35 : 0.65) + dy
  const vertical = y < 0.5 ? 'top' : 'bottom'
  return x < 0.5 ? `${vertical}-left` : `${vertical}-right`
}

function mapToFrame(rect: Rect, frame: Rect): Rect {
  return {
    x: frame.x + rect.x * frame.w,
    y: frame.y + rect.y * frame.h,
    w: rect.w * frame.w,
    h: rect.h * frame.h,
  }
}

function intersectRects(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  const right = Math.min(a.x + a.w, b.x + b.w)
  const bottom = Math.min(a.y + a.h, b.y + b.h)
  if (right <= x || bottom <= y) return null
  return { x, y, w: right - x, h: bottom - y }
}

export function shapeRect(shape: GestureShape, frames: GestureFrames): Rect | null {
  return intersectRects(mapToFrame(shape.rect, frames[shape.frame]), frames.zone)
}

export function hitTestShapes(
  shapes: GestureShape[],
  frames: GestureFrames,
  point: { x: number; y: number },
  pad: number,
): string | null {
  let nearest: { id: string; distance: number } | null = null
  for (const shape of shapes) {
    if (LARGE_TARGET_IDS.includes(shape.id)) continue
    const rect = shapeRect(shape, frames)
    if (!rect) continue
    const distance = Math.max(rect.x - point.x, point.x - rect.x - rect.w, rect.y - point.y, point.y - rect.y - rect.h, 0)
    if (distance <= pad && (!nearest || distance < nearest.distance)) nearest = { id: shape.id, distance }
  }
  if (nearest) return nearest.id
  for (const shape of shapes) {
    if (!LARGE_TARGET_IDS.includes(shape.id)) continue
    const rect = shapeRect(shape, frames)
    if (!rect) continue
    const extra = shape.id === CAR_TARGET_ID ? pad : 0
    if (
      point.x >= rect.x - extra &&
      point.x <= rect.x + rect.w + extra &&
      point.y >= rect.y - extra &&
      point.y <= rect.y + rect.h + extra
    ) {
      return shape.id
    }
  }
  return null
}
