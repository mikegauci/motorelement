import type { BackgroundPreset, EmblemPreset, FontOption, PrintZoneCorner } from './types'
import { isWallArt, wallArtBlankMockup, wallArtMockupZone, wallArtPrintSize } from '@/lib/shop/wallArt'

export const SESSION_KEY = 'car-vector-session-v1'
export const PENDING_GENERATION_KEY = 'car-vector-pending-generation-v1'
export const PENDING_SECOND_GENERATION_KEY = 'car-vector-pending-second-generation-v1'
export const PENDING_BACKGROUND_KEY = 'car-vector-pending-background-v1'
const DESIGNER_PLACEHOLDER_BLACK_URL = '/placeholders/your-custom-designed-artwork-black.svg'
const DESIGNER_PLACEHOLDER_WHITE_URL = '/placeholders/your-custom-designed-artwork-white.svg'
export const NO_BACKGROUND_PRESET_URL = '/presets/no-background.svg'

export function isRealBackgroundUrl(url: string | null | undefined): boolean {
  if (!url?.trim()) return false
  return !url.includes('no-background.svg')
}

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  { id: 'retrowave', name: 'Retrowave', src: '/presets/retrowave.png' },
  { id: 'mount-fuji', name: 'Mount Fuji', src: '/presets/mount-fuji.png' },
  { id: 'mountain-pass', name: 'Mountain Pass', src: '/presets/mountain-pass.png' },
  { id: 'eternal-path', name: 'Eternal Path', src: '/presets/eternal-path.png' },
  { id: 'miami', name: 'Miami', src: '/presets/miami.png' },
  { id: 'racetrack', name: 'Racetrack', src: '/presets/racetrack.png' },
  { id: 'las-vegas', name: 'Las Vegas', src: '/presets/las-vegas.png' },
  { id: 'cyberpunk', name: 'Cyberpunk', src: '/presets/cyberpunk.png' },
  { id: 'daikouku', name: 'Daikouku', src: '/presets/daikouku.png' },
  { id: 'daytona-beach', name: 'Daytona Beach', src: '/presets/daytona-beach.png' },
  { id: 'dystopia', name: 'Dystopia', src: '/presets/dystopia.png' },
  { id: 'forest', name: 'Forest', src: '/presets/forest.png' },
  { id: 'godzilla', name: 'Godzilla', src: '/presets/godzilla.png' },
  { id: 'london', name: 'London', src: '/presets/london.png' },
  { id: 'new-york', name: 'New York', src: '/presets/new-york.png' },
  { id: 'sakura', name: 'Sakura', src: '/presets/sakura.png' },
  { id: 'sand-dunes', name: 'Sand Dunes', src: '/presets/sand-dunes.png' },
  { id: 'shibuya-crossing', name: 'Shibuya Crossing', src: '/presets/shibuya-crossing.png' },
  { id: 'synthwave', name: 'Synthwave', src: '/presets/synthwave.png' },
  { id: 'touge', name: 'Touge', src: '/presets/touge.png' },
  { id: 'vaporwave', name: 'Vaporwave', src: '/presets/vaporwave.png' },
  { id: 'wangan', name: 'Wangan', src: '/presets/wangan.png' },
]

const FLAGS = [
  { slug: 'japan', name: 'Japan' },
  { slug: 'usa', name: 'USA' },
  { slug: 'germany', name: 'Germany' },
  { slug: 'italy', name: 'Italy' },
  { slug: 'uk', name: 'UK' },
  { slug: 'france', name: 'France' },
  { slug: 'spain', name: 'Spain' },
  { slug: 'mexico', name: 'Mexico' },
  { slug: 'sweden', name: 'Sweden' },
  { slug: 'canada', name: 'Canada' },
]

const BADGES: Array<{ slug: string; name: string; cornerSizePct?: number }> = [
  { slug: 'toyota', name: 'Toyota' },
  { slug: 'honda', name: 'Honda' },
  { slug: 'nissan', name: 'Nissan' },
  { slug: 'mazda', name: 'Mazda' },
  { slug: 'subaru', name: 'Subaru' },
  { slug: 'mitsubishi', name: 'Mitsubishi' },
  { slug: 'lexus', name: 'Lexus' },
  { slug: 'acura', name: 'Acura' },
  { slug: 'bmw', name: 'BMW' },
  { slug: 'mercedes', name: 'Mercedes' },
  { slug: 'audi', name: 'Audi', cornerSizePct: 0.18 },
  { slug: 'volkswagen', name: 'Volkswagen' },
  { slug: 'porsche', name: 'Porsche' },
  { slug: 'ferrari', name: 'Ferrari' },
  { slug: 'lamborghini', name: 'Lamborghini' },
  { slug: 'ford', name: 'Ford', cornerSizePct: 0.18 },
  { slug: 'chevrolet', name: 'Chevrolet', cornerSizePct: 0.18 },
  { slug: 'dodge', name: 'Dodge', cornerSizePct: 0.24 },
  { slug: 'volvo', name: 'Volvo' },
  { slug: 'mini', name: 'Mini', cornerSizePct: 0.18 },
]

export const FLAG_PRESET_PREFIX = 'flag-'
export const BADGE_PRESET_PREFIX = 'badge-'

export const FLAG_PRESETS: EmblemPreset[] = FLAGS.map(({ slug, name }) => ({
  id: `${FLAG_PRESET_PREFIX}${slug}`,
  name,
  src: `/presets/flags/${slug}.png`,
  thumbSrc: `/presets/flags/${slug}.svg`,
}))

function badgeTone(colorTitle: string | null | undefined) {
  return isLightGarmentSlug(getGarmentColorSlug(colorTitle)) ? 'black' : 'white'
}

export function cornerBadge(presetId: string | null | undefined) {
  const badge = BADGES.find(({ slug }) => `${BADGE_PRESET_PREFIX}${slug}` === presetId)
  return badge ? { name: badge.name, sizePct: badge.cornerSizePct ?? 0.12 } : null
}

export function badgePresets(colorTitle: string | null | undefined): EmblemPreset[] {
  const tone = badgeTone(colorTitle)
  return BADGES.map(({ slug, name }) => ({
    id: `${BADGE_PRESET_PREFIX}${slug}`,
    name,
    src: `/presets/badges/${slug}-${tone}.png`,
    thumbSrc: `/presets/badges/${slug}-${tone}.svg`,
  }))
}

export function findBackgroundPreset(
  id: string | null,
  colorTitle: string | null | undefined,
): BackgroundPreset | undefined {
  if (!id) return undefined
  return [...BACKGROUND_PRESETS, ...FLAG_PRESETS, ...badgePresets(colorTitle)].find((p) => p.id === id)
}

export function isEmblemPresetUrl(url: string | null | undefined): boolean {
  return !!url && /^\/presets\/(flags|badges)\//.test(url)
}

export const CORNER_OPTIONS: Array<{ value: PrintZoneCorner; label: string }> = [
  { value: 'top-left', label: 'Top left' },
  { value: 'top-right', label: 'Top right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'bottom-right', label: 'Bottom right' },
]

export const BADGE_CORNER_OPTIONS = CORNER_OPTIONS.filter((corner) => corner.value.startsWith('top'))

export const CUSTOM_BACKGROUND_NEW = 'custom-new'
export const CUSTOM_BACKGROUND_PREFIX = 'custom-'

/**
 * Preset art is scaled inside the square; the car is scaled to the same width as that
 * layer so it matches the circular artwork diameter (not full canvas width).
 */
export const COMPOSITE = {
  bgWidthPct: 0.74,
  bgTopPct: 0.055,
  carLiftPct: 0.11,
  exportSize: 4096,
}

export const CORNER_CLEAR_RADIUS_FR = 0.49

export const TEXT_FONTS: FontOption[] = [
  { value: 'Arial', label: 'Arial' },
  { value: 'Impact', label: 'Impact' },
  { value: 'Georgia', label: 'Georgia' },
  { value: 'Trebuchet MS', label: 'Trebuchet MS' },
  { value: 'Courier New', label: 'Courier New' },
  { value: 'Times New Roman', label: 'Times New Roman' },
  { value: 'Verdana', label: 'Verdana' },
  { value: 'Tahoma', label: 'Tahoma' },
]


const BLANK_MOCKUP_IMAGES: Record<'front' | 'back', Record<string, Record<string, string>>> = {
  front: {
    't-shirt': {
      white: '/images/mockups/t-shirt/front-white-t-shirt.jpg',
      black: '/images/mockups/t-shirt/front-black-t-shirt.jpg',
      grey:  '/images/mockups/t-shirt/front-grey-t-shirt.jpg',
      navy:  '/images/mockups/t-shirt/front-navy-t-shirt.jpg',
    },
    hoodie: {
      white: '/images/mockups/hoodie/front-white-hoodie.png',
      black: '/images/mockups/hoodie/front-black-hoodie.png',
      grey:  '/images/mockups/hoodie/front-grey-hoodie.png',
      navy:  '/images/mockups/hoodie/front-navy-hoodie.png',
    },
    mug: {
      white: '/images/mockups/mug/11oz.png',
    },
  },
  back: {
    't-shirt': {
      white: '/images/mockups/t-shirt/back-white-t-shirt.jpg',
      black: '/images/mockups/t-shirt/back-black-t-shirt.jpg',
      grey:  '/images/mockups/t-shirt/back-grey-t-shirt.jpg',
      navy:  '/images/mockups/t-shirt/back-navy-t-shirt.jpg',
    },
    hoodie: {
      white: '/images/mockups/hoodie/back-white-hoodie.png',
      black: '/images/mockups/hoodie/back-black-hoodie.png',
      grey:  '/images/mockups/hoodie/back-grey-hoodie.png',
      navy:  '/images/mockups/hoodie/back-navy-hoodie.png',
    },
  },
}

const MUG_SIZE_MOCKUPS: Record<string, Record<string, string>> = {
  '11oz': {
    white: '/images/mockups/mug/11oz.png',
    black: '/images/mockups/mug/11oz-black.png',
  },
  '15oz': {
    white: '/images/mockups/mug/15oz.png',
    black: '/images/mockups/mug/15oz-black.png',
  },
}

const MUG_SIZE_MOCKUP_ZONES: Record<string, { xPct: number; yPct: number; widthPct: number }> = {
  '11oz': { xPct: 0.26, yPct: 0.30, widthPct: 0.39 },
  '15oz': { xPct: 0.29, yPct: 0.32, widthPct: 0.34 },
}

const MUG_PRINT_AREAS: Record<string, SideSize> = {
  '11oz': { width: 2475, height: 1155 },
  '15oz': { width: 2475, height: 1275 },
}

export const MUG_FACE_ASPECT = 2475 / 3000

function normalizeMugSizeKey(sizeTitle?: string | null): string | null {
  if (sizeTitle == null || !String(sizeTitle).trim()) return null
  const key = String(sizeTitle).toLowerCase().replace(/\s+/g, '')
  return MUG_SIZE_MOCKUPS[key] ? key : null
}

const COLOR_TITLE_TO_SLUG: Record<string, string> = {
  'sport grey': 'grey',
  'sport gray': 'grey',
  'dark heather': 'grey',
}

function colorSlug(title: string): string {
  const lower = title.toLowerCase().trim()
  return COLOR_TITLE_TO_SLUG[lower] ?? lower.replace(/\s+/g, '-')
}

function getGarmentColorSlug(colorTitle: string | null | undefined): string | null {
  if (colorTitle == null || !String(colorTitle).trim()) return null
  return colorSlug(String(colorTitle))
}

function resolveMugMockup(sizeTitle?: string | null, colorTitle?: string | null): string {
  const sizeKey = normalizeMugSizeKey(sizeTitle) ?? '11oz'
  const sizeMap = MUG_SIZE_MOCKUPS[sizeKey] ?? MUG_SIZE_MOCKUPS['11oz']
  const slug = getGarmentColorSlug(colorTitle) ?? 'white'
  return sizeMap[slug] ?? sizeMap.white ?? Object.values(sizeMap)[0]
}

type CornerLogoPreset =
  | { id: string; label: string; kind: 'single'; src: string }
  | { id: string; label: string; kind: 'paired'; lightSrc: string; darkSrc: string }

export const LOGO_CORNER_PRESETS: CornerLogoPreset[] = [
  { id: 'retro-cursive', label: 'Retro Cursive', kind: 'single', src: '/logo-presets/retro-cursive.png' },
  { id: 'menace', label: 'Menace', kind: 'paired', lightSrc: '/logo-presets/menace-black.png', darkSrc: '/logo-presets/menace.png' },
  { id: 'thunder', label: 'Thunder', kind: 'paired', lightSrc: '/logo-presets/thunder-black.png', darkSrc: '/logo-presets/thunder.png' },
  { id: 'voyager', label: 'Voyager', kind: 'paired', lightSrc: '/logo-presets/voyager-black.png', darkSrc: '/logo-presets/voyager.png' },
  { id: 'winners-circle', label: 'Winners Circle', kind: 'paired', lightSrc: '/logo-presets/winners-circle-black.png', darkSrc: '/logo-presets/winners-circle.png' },
]

function isLightGarmentSlug(slug: string | null): boolean {
  return slug === 'white' || slug === 'grey'
}

export function resolveDesignerPlaceholderUrl(colorTitle: string | null | undefined): string {
  const slug = getGarmentColorSlug(colorTitle)
  return isLightGarmentSlug(slug)
    ? DESIGNER_PLACEHOLDER_BLACK_URL
    : DESIGNER_PLACEHOLDER_WHITE_URL
}

const LIGHT_GARMENT_FALLBACK_HEX: Record<string, string> = {
  white: '#ffffff',
  grey: '#c8c8c8',
}

export function resolveCornerPresetTileColor(
  colorTitle: string | null | undefined,
  colorHex: string | null | undefined,
): string | null {
  const slug = getGarmentColorSlug(colorTitle)
  if (!slug || !isLightGarmentSlug(slug)) return null
  const hex = colorHex?.trim()
  if (hex && /^#?[0-9a-f]{6}$/i.test(hex)) return hex.startsWith('#') ? hex : `#${hex}`
  return LIGHT_GARMENT_FALLBACK_HEX[slug]
}

export function getCornerLogoPresetLabel(presetId: string): string | null {
  return LOGO_CORNER_PRESETS.find((p) => p.id === presetId)?.label ?? cornerBadge(presetId)?.name ?? null
}

export function resolveCornerLogoPresetSrc(presetId: string, colorTitle: string | null | undefined): string {
  if (cornerBadge(presetId)) {
    return `/presets/badges/corner/${presetId.slice(BADGE_PRESET_PREFIX.length)}-${badgeTone(colorTitle)}.png`
  }
  const preset = LOGO_CORNER_PRESETS.find((p) => p.id === presetId)
  if (!preset) return ''
  if (preset.kind === 'single') return preset.src
  const slug = getGarmentColorSlug(colorTitle)
  return isLightGarmentSlug(slug) ? preset.lightSrc : preset.darkSrc
}

export function getBlankMockupImage(
  productType?: string,
  colorTitle?: string,
  side: 'front' | 'back' = 'front',
  sizeTitle?: string | null,
): string | null {
  if (productType === 'mug') {
    return resolveMugMockup(sizeTitle, colorTitle)
  }
  if (isWallArt(productType)) {
    return wallArtBlankMockup(productType, colorTitle, sizeTitle)
  }
  const sideMap = BLANK_MOCKUP_IMAGES[side]
  if (!sideMap) return null
  const typeMap = sideMap[productType ?? '']
  if (!typeMap) return null
  if (colorTitle == null || !String(colorTitle).trim()) return Object.values(typeMap)[0] ?? null
  const slug = getGarmentColorSlug(colorTitle)
  if (!slug) return Object.values(typeMap)[0] ?? null
  return typeMap[slug] ?? null
}

type SideBox = {
  xPct: number
  yPct: number
  widthPct: number
}

type SideSize = { width: number; height: number }

interface ProductProfile {
  mockupZone: { front: SideBox; back?: SideBox }
  printArea: { front: SideSize; back?: SideSize }
  printExportMultiplier: { front: number; back?: number }
}

const WALL_ART_PROFILE: ProductProfile = {
  mockupZone: {
    front: { xPct: 0.2, yPct: 0.2, widthPct: 0.6 },
  },
  printArea: {
    front: { width: COMPOSITE.exportSize, height: COMPOSITE.exportSize },
  },
  printExportMultiplier: { front: 1 },
}

const PRODUCT_PROFILES: Record<string, ProductProfile> = {
  't-shirt': {
    mockupZone: {
      front: { xPct: 0.34, yPct: 0.285, widthPct: 0.32 },
      back:  { xPct: 0.34, yPct: 0.245, widthPct: 0.32 },
    },
    printArea: {
      front: { width: 3951, height: 4919 },
      back:  { width: 3951, height: 4919 },
    },
    printExportMultiplier: { front: 1, back: 1 },
  },
  hoodie: {
    mockupZone: {
      front: { xPct: 0.37, yPct: 0.33, widthPct: 0.24 },
      back:  { xPct: 0.3415, yPct: 0.295, widthPct: 0.34 },
    },
    printArea: {
      front: { width: 2609, height: 2872 },
      back:  { width: 4200, height: 4800 },
    },
    printExportMultiplier: { front: 0.63, back: 1 },
  },
  mug: {
    mockupZone: {
      front: MUG_SIZE_MOCKUP_ZONES['11oz'],
    },
    printArea: {
      front: MUG_PRINT_AREAS['11oz'],
    },
    printExportMultiplier: { front: 0.35 },
  },
  poster: WALL_ART_PROFILE,
  canvas: WALL_ART_PROFILE,
}

const DEFAULT_PRODUCT_PROFILE = PRODUCT_PROFILES['t-shirt']

function getProductProfile(productType?: string): ProductProfile {
  return PRODUCT_PROFILES[productType ?? ''] ?? DEFAULT_PRODUCT_PROFILE
}

const CHEST_PRINT_PROFILES: Record<string, { mockupZone: SideBox; printArea: SideSize }> = {
  't-shirt': {
    mockupZone: PRODUCT_PROFILES['t-shirt'].mockupZone.front,
    printArea: PRODUCT_PROFILES['t-shirt'].printArea.front,
  },
  hoodie: {
    mockupZone: { xPct: 0.312, yPct: 0.326, widthPct: 0.363 },
    printArea: { width: 4500, height: 3000 },
  },
}

export function getChestPrintZone(productType?: string) {
  const { mockupZone, printArea } =
    CHEST_PRINT_PROFILES[productType ?? ''] ?? CHEST_PRINT_PROFILES['t-shirt']
  return {
    ...mockupZone,
    heightPct: mockupZone.widthPct * (printArea.height / printArea.width),
    printWidth: printArea.width,
    printHeight: printArea.height,
    artUnitPct: getProductProfile(productType).mockupZone.front.widthPct / mockupZone.widthPct,
  }
}

export type PrintExportMultiplierOverrides = Partial<
  Record<'front' | 'back', number>
>

export function getPrintExportMultiplier(
  productType: string | undefined,
  side: 'front' | 'back',
  overrides?: PrintExportMultiplierOverrides | null,
): number {
  const multipliers = getProductProfile(productType).printExportMultiplier
  const base = multipliers[side] ?? multipliers.front
  const o = overrides?.[side]
  if (o != null && Number.isFinite(o) && o > 0) return o
  return base
}

export function getPrintAreaSize(
  productType?: string,
  side: 'front' | 'back' = 'front',
  sizeTitle?: string | null,
): SideSize {
  if (isWallArt(productType)) return wallArtPrintSize(productType, sizeTitle)
  if (productType === 'mug') return MUG_PRINT_AREAS[normalizeMugSizeKey(sizeTitle) ?? '11oz']
  const profile = getProductProfile(productType)
  return profile.printArea[side] ?? profile.printArea.front
}

export function getMockupPrintZone(
  productType?: string,
  side: 'front' | 'back' = 'front',
  sizeTitle?: string | null,
) {
  if (isWallArt(productType)) return wallArtMockupZone(productType, sizeTitle)
  const profile = getProductProfile(productType)
  const resolvedSide = productType === 'mug' ? 'front' : side
  let z = profile.mockupZone[resolvedSide] ?? profile.mockupZone.front
  if (productType === 'mug') {
    const sizeKey = normalizeMugSizeKey(sizeTitle) ?? '11oz'
    z = MUG_SIZE_MOCKUP_ZONES[sizeKey] ?? z
  }
  const pa = profile.printArea[resolvedSide] ?? profile.printArea.front
  const printAspect = productType === 'mug' ? MUG_FACE_ASPECT : pa.width / pa.height
  return {
    xPct: z.xPct,
    yPct: z.yPct,
    widthPct: z.widthPct,
    heightPct: z.widthPct / printAspect,
  }
}

export function getCornerPrintZone(
  productType?: string,
  side: 'front' | 'back' = 'front',
  sizeTitle?: string | null,
) {
  return productType === 'hoodie' && side === 'front'
    ? getChestPrintZone(productType)
    : getMockupPrintZone(productType, side, sizeTitle)
}

export function cornerEdgeInset(productType?: string) {
  return isWallArt(productType) || productType === 'mug'
    ? { left: 0.07, right: 0.05, y: 0.02 }
    : { left: 0.012, right: 0.012, y: 0.012 }
}
