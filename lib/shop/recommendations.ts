import { parseLevelRotation } from './carRotation'

export const CAR_ORIGINS = ['jdm', 'euro', 'us', 'other'] as const
export const CAR_ERAS = ['classic', 'retro', 'modern'] as const

export const CAR_BODIES = ['sports', 'sedan', 'offroad', 'truck', 'suv', 'other'] as const

export type CarOrigin = (typeof CAR_ORIGINS)[number]
export type CarEra = (typeof CAR_ERAS)[number]
export type CarBody = (typeof CAR_BODIES)[number]

export interface CarTags {
  make: string | null
  origin: CarOrigin
  era: CarEra
  body: CarBody | null
  bodyColor: string
  bodyColorHex: string | null
  levelRotation: number | null
}

export const CAR_ORIGIN_LABELS: Record<CarOrigin, string> = {
  jdm: 'JDM',
  euro: 'Euro',
  us: 'US',
  other: 'Other',
}

export const CAR_ERA_LABELS: Record<CarEra, string> = {
  classic: 'Classic',
  retro: '80s–90s',
  modern: 'Modern',
}

export const CAR_BODY_LABELS: Record<CarBody, string> = {
  sports: 'Sports',
  sedan: 'Sedan',
  offroad: 'Off-road',
  truck: 'Truck',
  suv: 'SUV',
  other: 'Other body',
}

const JAPANESE_PRESETS = ['mount-fuji', 'eternal-path', 'touge', 'wangan', 'daikouku', 'godzilla', 'sakura', 'retrowave']
const AMERICAN_PRESETS = ['miami', 'daytona-beach', 'las-vegas', 'new-york', 'synthwave', 'retrowave']
const EUROPEAN_PRESETS = ['london', 'racetrack', 'mountain-pass', 'forest', 'eternal-path', 'retrowave', 'synthwave']
const OFFROAD_PRESETS = ['mountain-pass', 'daytona-beach', 'forest', 'sand-dunes', 'miami', 'retrowave']
const CLASSIC_PRESETS = ['retrowave', 'synthwave', 'vaporwave', 'cyberpunk', 'dystopia']

const ORIGIN_PRESETS: Partial<Record<CarOrigin, string[]>> = {
  jdm: JAPANESE_PRESETS,
  us: AMERICAN_PRESETS,
  euro: EUROPEAN_PRESETS,
}

const RECOMMENDED_PRESET_COUNT = 8

function matchingPresetLists(tags: CarTags): string[][] {
  const lists: string[][] = []
  const originList = ORIGIN_PRESETS[tags.origin]
  if (originList) lists.push(originList)
  if (tags.body === 'offroad') lists.push(OFFROAD_PRESETS)
  if (tags.era === 'classic' || tags.era === 'retro') lists.push(CLASSIC_PRESETS)
  return lists
}

export function rankPresetIds(presetIds: string[], tags: CarTags | null): string[] {
  if (!tags) return []
  const available = new Set(presetIds)
  const lists = matchingPresetLists(tags).map((list) => list.filter((id) => available.has(id)))
  const picked: string[] = []
  const add = (id: string) => {
    if (picked.length < RECOMMENDED_PRESET_COUNT && !picked.includes(id)) picked.push(id)
  }

  if (lists.length > 1) {
    const counts = new Map<string, number>()
    for (const list of lists) for (const id of list) counts.set(id, (counts.get(id) ?? 0) + 1)
    for (const list of lists) for (const id of list) if ((counts.get(id) ?? 0) > 1) add(id)
  }

  const cursors = lists.map(() => 0)
  while (picked.length < RECOMMENDED_PRESET_COUNT) {
    let advanced = false
    lists.forEach((list, i) => {
      while (cursors[i] < list.length && picked.includes(list[cursors[i]])) cursors[i] += 1
      if (cursors[i] < list.length) {
        add(list[cursors[i]])
        cursors[i] += 1
        advanced = true
      }
    })
    if (!advanced) break
  }
  return picked
}

const MAKE_FLAGS: Record<string, string> = {
  toyota: 'japan',
  honda: 'japan',
  nissan: 'japan',
  mazda: 'japan',
  subaru: 'japan',
  mitsubishi: 'japan',
  lexus: 'japan',
  acura: 'japan',
  infiniti: 'japan',
  suzuki: 'japan',
  daihatsu: 'japan',
  isuzu: 'japan',
  datsun: 'japan',
  bmw: 'germany',
  mercedes: 'germany',
  audi: 'germany',
  volkswagen: 'germany',
  porsche: 'germany',
  opel: 'germany',
  ferrari: 'italy',
  lamborghini: 'italy',
  'alfa-romeo': 'italy',
  fiat: 'italy',
  abarth: 'italy',
  lancia: 'italy',
  maserati: 'italy',
  pagani: 'italy',
  mini: 'uk',
  'aston-martin': 'uk',
  mclaren: 'uk',
  lotus: 'uk',
  jaguar: 'uk',
  'land-rover': 'uk',
  bentley: 'uk',
  'rolls-royce': 'uk',
  tvr: 'uk',
  renault: 'france',
  peugeot: 'france',
  citroen: 'france',
  alpine: 'france',
  bugatti: 'france',
  seat: 'spain',
  cupra: 'spain',
  volvo: 'sweden',
  saab: 'sweden',
  koenigsegg: 'sweden',
  ford: 'usa',
  chevrolet: 'usa',
  dodge: 'usa',
  plymouth: 'usa',
  pontiac: 'usa',
  cadillac: 'usa',
  buick: 'usa',
  gmc: 'usa',
  jeep: 'usa',
  chrysler: 'usa',
  lincoln: 'usa',
  tesla: 'usa',
  ram: 'usa',
}

export const CAR_MAKES = Object.keys(MAKE_FLAGS)

const MAKE_ALIASES: Record<string, string> = {
  vw: 'volkswagen',
  'mercedes-benz': 'mercedes',
  'mercedes-amg': 'mercedes',
  chevy: 'chevrolet',
  corvette: 'chevrolet',
  alfa: 'alfa-romeo',
  'range-rover': 'land-rover',
}

const ORIGIN_FLAGS: Partial<Record<CarOrigin, string>> = { jdm: 'japan', us: 'usa' }

function parseCarMake(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const slug = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  const make = MAKE_ALIASES[slug] ?? slug
  return Object.hasOwn(MAKE_FLAGS, make) ? make : null
}

export function suggestedEmblems(tags: CarTags | null): { flag: string | null; badge: string | null } {
  if (!tags) return { flag: null, badge: null }
  return {
    flag: (tags.make && MAKE_FLAGS[tags.make]) || ORIGIN_FLAGS[tags.origin] || null,
    badge: tags.make,
  }
}

function hexLuminance(hex: string | null | undefined): number | null {
  const m = typeof hex === 'string' ? /^#?([0-9a-f]{6})$/i.exec(hex.trim()) : null
  if (!m) return null
  const n = parseInt(m[1], 16)
  const channel = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
}

export interface TextDefaults {
  color: string
  shadow: 'off' | 'black' | 'white'
  yPct: number
}

export function textDefaultsFor({
  garmentColorHex,
  textOnArtworkSide,
  textSide,
}: {
  garmentColorHex: string | null
  textOnArtworkSide: boolean
  textSide: 'front' | 'back'
}): TextDefaults {
  const luminance = hexLuminance(garmentColorHex)
  const lightGarment = luminance !== null && luminance > 0.4
  const yPct = textOnArtworkSide ? 0.06 : textSide === 'back' ? 0.1 : 0.2
  return lightGarment
    ? { color: '#111111', shadow: 'off', yPct }
    : { color: '#ffffff', shadow: 'black', yPct }
}

export function parseCarTags(value: unknown): CarTags | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  const origin = String(v.origin ?? '').toLowerCase()
  const era = String(v.era ?? '').toLowerCase()
  if (!(CAR_ORIGINS as readonly string[]).includes(origin)) return null
  if (!(CAR_ERAS as readonly string[]).includes(era)) return null
  const body = String(v.body ?? v.body_type ?? '').toLowerCase()
  const rawColor = v.bodyColor ?? v.body_color
  const rawHex = v.bodyColorHex ?? v.body_color_hex
  const hex = typeof rawHex === 'string' && /^#[0-9a-f]{6}$/i.test(rawHex.trim()) ? rawHex.trim().toLowerCase() : null
  return {
    make: parseCarMake(v.make),
    origin: origin as CarOrigin,
    era: era as CarEra,
    body: (CAR_BODIES as readonly string[]).includes(body) ? (body as CarBody) : null,
    bodyColor: typeof rawColor === 'string' ? rawColor.trim().slice(0, 40).toLowerCase() : '',
    bodyColorHex: hex,
    levelRotation: parseLevelRotation(v),
  }
}
