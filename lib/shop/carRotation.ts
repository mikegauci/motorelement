export const MAX_CAR_ROTATION = 45

const AUTO_MIN_DEGREES = 3
const AUTO_MAX_DEGREES = 35

export function clampCarRotation(degrees: number) {
  if (!Number.isFinite(degrees)) return 0
  return Math.min(MAX_CAR_ROTATION, Math.max(-MAX_CAR_ROTATION, Math.round(degrees))) || 0
}

export function turnBetween(from: { x: number; y: number }, to: { x: number; y: number }) {
  const turn = ((Math.atan2(to.y, to.x) - Math.atan2(from.y, from.x)) * 180) / Math.PI
  if (turn > 180) return turn - 360
  return turn < -180 ? turn + 360 : turn
}

export function parseLevelRotation(tags: Record<string, unknown>): number | null {
  if (typeof tags.levelRotation === 'number') return clampCarRotation(tags.levelRotation)
  const direction = String(tags.level_direction ?? '').toLowerCase()
  if (String(tags.level_confidence ?? '').toLowerCase() !== 'high') return null
  if (direction === 'none') return 0
  if (direction !== 'clockwise' && direction !== 'counterclockwise') return null
  if (tags.level_degrees === null || tags.level_degrees === undefined || tags.level_degrees === '') return null
  const degrees = Number(tags.level_degrees)
  if (!Number.isFinite(degrees) || degrees < 0 || degrees > AUTO_MAX_DEGREES) return null
  if (degrees < AUTO_MIN_DEGREES) return 0
  return clampCarRotation(direction === 'clockwise' ? degrees : -degrees)
}

export function rotatedBounds(points: ArrayLike<number>, degrees: number) {
  const angle = (degrees * Math.PI) / 180
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let i = 0; i < points.length; i += 2) {
    const x = points[i] * cos - points[i + 1] * sin
    const y = points[i] * sin + points[i + 1] * cos
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  return { minX, minY, w: maxX - minX, h: maxY - minY }
}
