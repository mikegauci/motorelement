export const CAR_ORIGINS = ['jdm', 'euro', 'us', 'other'] as const
export const CAR_ERAS = ['classic', 'retro', 'modern'] as const

export type CarOrigin = (typeof CAR_ORIGINS)[number]
export type CarEra = (typeof CAR_ERAS)[number]

export interface CarTags {
  origin: CarOrigin
  era: CarEra
  bodyColor: string
  bodyColorHex: string | null
}

export const CAR_ORIGIN_LABELS: Record<CarOrigin, string> = {
  jdm: 'JDM',
  euro: 'Euro',
  us: 'US',
  other: 'Other',
}

export const CAR_ERA_LABELS: Record<CarEra, string> = {
  classic: 'Classic',
  retro: '80s–00s',
  modern: 'Modern',
}

type PresetAffinity = {
  origin?: Partial<Record<CarOrigin, number>>
  era?: Partial<Record<CarEra, number>>
}

const PRESET_AFFINITY: Record<string, PresetAffinity> = {
  retrowave: { origin: { us: 1 }, era: { retro: 2 } },
  'mount-fuji': { origin: { jdm: 2 } },
  'mountain-pass': { origin: { euro: 2, jdm: 1 } },
  'eternal-path': { era: { classic: 1 } },
  miami: { origin: { us: 2 }, era: { retro: 1 } },
  racetrack: { origin: { euro: 1 }, era: { modern: 1 } },
  'las-vegas': { origin: { us: 2 } },
  cyberpunk: { origin: { jdm: 1 }, era: { modern: 2 } },
  daikouku: { origin: { jdm: 3 } },
  'daytona-beach': { origin: { us: 2 }, era: { classic: 1 } },
  dystopia: { era: { modern: 1 } },
  forest: { origin: { euro: 1 } },
  godzilla: { origin: { jdm: 2 } },
  london: { origin: { euro: 3 } },
  'new-york': { origin: { us: 2 } },
  sakura: { origin: { jdm: 2 } },
  'sand-dunes': { era: { classic: 1 } },
  'shibuya-crossing': { origin: { jdm: 3 } },
  synthwave: { era: { retro: 2 } },
  touge: { origin: { jdm: 3 }, era: { retro: 1 } },
  vaporwave: { era: { retro: 2 } },
  wangan: { origin: { jdm: 3 }, era: { retro: 1 } },
}

const RECOMMENDED_PRESET_COUNT = 3

export function rankPresetIds(presetIds: string[], tags: CarTags | null): string[] {
  if (!tags) return []
  return presetIds
    .map((id, index) => {
      const affinity = PRESET_AFFINITY[id]
      const score =
        (affinity?.origin?.[tags.origin] ?? 0) + (affinity?.era?.[tags.era] ?? 0)
      return { id, index, score }
    })
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, RECOMMENDED_PRESET_COUNT)
    .map((p) => p.id)
}

export function joinNames(names: string[]) {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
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
  const rawColor = v.bodyColor ?? v.body_color
  const rawHex = v.bodyColorHex ?? v.body_color_hex
  const hex = typeof rawHex === 'string' && /^#[0-9a-f]{6}$/i.test(rawHex.trim()) ? rawHex.trim().toLowerCase() : null
  return {
    origin: origin as CarOrigin,
    era: era as CarEra,
    bodyColor: typeof rawColor === 'string' ? rawColor.trim().slice(0, 40).toLowerCase() : '',
    bodyColorHex: hex,
  }
}
