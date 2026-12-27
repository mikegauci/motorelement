const WALL_ART_TYPES = ['poster', 'canvas'] as const

type WallArtType = (typeof WALL_ART_TYPES)[number]

const WALL_ART_INSET = 5 / 800
const WALL_ART_PRINT_LONG_SIDE = 4096
const WALL_ART_BLOCKED_COUNTRIES: Record<WallArtType, readonly string[]> = {
  poster: [],
  canvas: ['NZ'],
}

const WALL_ART_FILL_PATHS: Record<string, string> = {
  white: 'product-images/wall-art/fill-white.png',
  black: 'product-images/wall-art/fill-black.png',
}

type Face = { xPct: number; yPct: number; wPct: number; hPct: number }

type WallArtSize = { variantId: number; face: Face }

const WALL_ART_SIZES: Record<WallArtType, Record<string, WallArtSize>> = {
  poster: {
    '12×18': { variantId: 33750, face: { xPct: 0.2267, yPct: 0.09, wPct: 0.5467, hPct: 0.82 } },
    '18×12': { variantId: 33743, face: { xPct: 0.09, yPct: 0.2267, wPct: 0.82, hPct: 0.5467 } },
    '16×20': { variantId: 33751, face: { xPct: 0.1725, yPct: 0.09, wPct: 0.6558, hPct: 0.82 } },
    '20×16': { variantId: 33744, face: { xPct: 0.09, yPct: 0.1717, wPct: 0.82, hPct: 0.6558 } },
    '18×24': { variantId: 33752, face: { xPct: 0.1925, yPct: 0.09, wPct: 0.615, hPct: 0.82 } },
    '24×18': { variantId: 33745, face: { xPct: 0.09, yPct: 0.1925, wPct: 0.82, hPct: 0.615 } },
    '24×36': { variantId: 33754, face: { xPct: 0.2267, yPct: 0.09, wPct: 0.5467, hPct: 0.82 } },
    '36×24': { variantId: 33747, face: { xPct: 0.09, yPct: 0.2267, wPct: 0.82, hPct: 0.5467 } },
  },
  canvas: {
    '8×10': { variantId: 101413, face: { xPct: 0.1608, yPct: 0.0758, wPct: 0.6783, hPct: 0.8483 } },
    '10×8': { variantId: 101412, face: { xPct: 0.0758, yPct: 0.1608, wPct: 0.8483, hPct: 0.6783 } },
    '12×16': { variantId: 91643, face: { xPct: 0.195, yPct: 0.0925, wPct: 0.61, hPct: 0.815 } },
    '16×12': { variantId: 91626, face: { xPct: 0.095, yPct: 0.1967, wPct: 0.81, hPct: 0.6067 } },
    '16×20': { variantId: 91646, face: { xPct: 0.175, yPct: 0.0933, wPct: 0.65, hPct: 0.8133 } },
    '20×16': { variantId: 91629, face: { xPct: 0.0933, yPct: 0.1742, wPct: 0.8133, hPct: 0.6517 } },
  },
}

export function isWallArt(productType: string | null | undefined): productType is WallArtType {
  return (WALL_ART_TYPES as readonly string[]).includes(productType ?? '')
}

export function isFrontOnlyProduct(productType: string | null | undefined) {
  return productType === 'mug' || isWallArt(productType)
}

function fillKey(color: string | null | undefined) {
  return color?.trim().toLowerCase() === 'black' ? 'black' : 'white'
}

export function isWallArtSize(productType: WallArtType, sizeTitle: string) {
  return Object.hasOwn(WALL_ART_SIZES[productType], sizeTitle)
}

function wallArtSize(productType: WallArtType, sizeTitle?: string | null): WallArtSize {
  const sizes = WALL_ART_SIZES[productType]
  return (sizeTitle ? sizes[sizeTitle.trim()] : undefined) ?? Object.values(sizes)[0]
}

export function wallArtBlankMockup(
  productType: WallArtType,
  color?: string | null,
  sizeTitle?: string | null,
) {
  const { variantId } = wallArtSize(productType, sizeTitle)
  return `/images/mockups/${productType}/${variantId}-${fillKey(color)}.jpg`
}

export function wallArtMockupZone(productType: WallArtType, sizeTitle?: string | null) {
  const { face } = wallArtSize(productType, sizeTitle)
  return {
    xPct: face.xPct + WALL_ART_INSET,
    yPct: face.yPct + WALL_ART_INSET,
    widthPct: face.wPct - 2 * WALL_ART_INSET,
    heightPct: face.hPct - 2 * WALL_ART_INSET,
  }
}

export function wallArtPrintSize(productType: WallArtType, sizeTitle?: string | null) {
  const zone = wallArtMockupZone(productType, sizeTitle)
  const aspect = zone.widthPct / zone.heightPct
  return {
    width: Math.round(WALL_ART_PRINT_LONG_SIDE * Math.min(1, aspect)),
    height: Math.round(WALL_ART_PRINT_LONG_SIDE * Math.min(1, 1 / aspect)),
  }
}

export function wallArtArtworkScale(variantId: number): number | null {
  for (const sizes of Object.values(WALL_ART_SIZES)) {
    const match = Object.values(sizes).find((size) => size.variantId === variantId)
    if (match) return (match.face.wPct - 2 * WALL_ART_INSET) / match.face.wPct
  }
  return null
}

export function wallArtFillUrl(color: string | null | undefined): string | null {
  const key = fillKey(color)
  if (key === 'white') return null
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!base) return null
  return `${base.replace(/\/$/, '')}/storage/v1/object/public/${WALL_ART_FILL_PATHS[key]}`
}

export function wallArtBlockedCountries(productTypes: string[]): string[] {
  return Array.from(
    new Set(productTypes.flatMap((type) => (isWallArt(type) ? WALL_ART_BLOCKED_COUNTRIES[type] : [])))
  )
}
