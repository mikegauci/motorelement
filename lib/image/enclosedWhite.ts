type EnclosedWhiteRegion = { pixels: Int32Array }

const NEAR_WHITE_MIN = 248
const MIN_REGION_PX = 12
const GUIDE_BACKGROUND_MAX = 128
const DETAIL_BACKGROUND_MAX = 64
const DETAIL_MIN_REGION_PX = 40
const LIGHT_BODY_RGB_MIN = 205
const LIGHT_BODY_SATURATION_MAX = 16
const LIGHT_BODY_SHARE_MAX = 0.12

export type ForegroundGuides = {
  light: Uint8Array | null
  light2k: Uint8Array | null
  heavy: Uint8Array | null
  dynamic: Uint8Array | null
}

function isOpaqueNearWhite(rgba: Buffer, p: number): boolean {
  const i = p * 4
  return (
    rgba[i + 3] > 0 &&
    rgba[i] >= NEAR_WHITE_MIN &&
    rgba[i + 1] >= NEAR_WHITE_MIN &&
    rgba[i + 2] >= NEAR_WHITE_MIN
  )
}

export function findEnclosedWhiteRegions(rgba: Buffer, width: number, height: number): EnclosedWhiteRegion[] {
  const total = width * height
  const seen = new Uint8Array(total)
  const regions: EnclosedWhiteRegion[] = []
  const stack = new Int32Array(total)

  for (let start = 0; start < total; start++) {
    if (seen[start] || !isOpaqueNearWhite(rgba, start)) continue
    seen[start] = 1
    let top = 0
    let size = 0
    stack[top++] = start
    const members: number[] = []
    while (top > 0) {
      const p = stack[--top]
      members.push(p)
      size++
      const x = p % width
      const y = (p - x) / width
      if (x > 0 && !seen[p - 1] && isOpaqueNearWhite(rgba, p - 1)) { seen[p - 1] = 1; stack[top++] = p - 1 }
      if (x < width - 1 && !seen[p + 1] && isOpaqueNearWhite(rgba, p + 1)) { seen[p + 1] = 1; stack[top++] = p + 1 }
      if (y > 0 && !seen[p - width] && isOpaqueNearWhite(rgba, p - width)) { seen[p - width] = 1; stack[top++] = p - width }
      if (y < height - 1 && !seen[p + width] && isOpaqueNearWhite(rgba, p + width)) { seen[p + width] = 1; stack[top++] = p + width }
    }
    if (size >= MIN_REGION_PX) regions.push({ pixels: Int32Array.from(members) })
  }
  return regions
}

function hasLightBody(rgba: Buffer, subject: Uint8Array): boolean {
  let subjectPixels = 0
  let lightPixels = 0
  for (let p = 0; p < subject.length; p++) {
    if (subject[p] < GUIDE_BACKGROUND_MAX) continue
    subjectPixels++
    const i = p * 4
    const min = Math.min(rgba[i], rgba[i + 1], rgba[i + 2])
    const max = Math.max(rgba[i], rgba[i + 1], rgba[i + 2])
    if (min >= LIGHT_BODY_RGB_MIN && max - min <= LIGHT_BODY_SATURATION_MAX) lightPixels++
  }
  return subjectPixels === 0 || lightPixels / subjectPixels >= LIGHT_BODY_SHARE_MAX
}

function guideMean(guide: Uint8Array | null, pixels: Int32Array): number {
  if (!guide) return 255
  let sum = 0
  for (let k = 0; k < pixels.length; k++) sum += guide[pixels[k]]
  return sum / pixels.length
}

export function clearBackgroundRegions(
  rgba: Buffer,
  regions: EnclosedWhiteRegion[],
  { light, light2k, heavy, dynamic }: ForegroundGuides,
): number {
  const subject = light ?? dynamic ?? heavy ?? light2k
  if (!subject) return 0
  const useDetail = !hasLightBody(rgba, subject)
  const isBackground = (pixels: Int32Array) => {
    if (guideMean(light, pixels) < GUIDE_BACKGROUND_MAX) return true
    if (!useDetail || pixels.length < DETAIL_MIN_REGION_PX) return false
    if (guideMean(dynamic, pixels) < DETAIL_BACKGROUND_MAX) return true
    return guideMean(light2k, pixels) < DETAIL_BACKGROUND_MAX && guideMean(heavy, pixels) < DETAIL_BACKGROUND_MAX
  }

  let cleared = 0
  for (const { pixels } of regions) {
    if (!isBackground(pixels)) continue
    for (let k = 0; k < pixels.length; k++) rgba[pixels[k] * 4 + 3] = 0
    cleared += pixels.length
  }
  return cleared
}
