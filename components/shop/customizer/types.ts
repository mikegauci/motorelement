export type PrintZoneCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

export interface PrintZoneCornerImage {
  enabled: boolean
  src: string | null
  presetId: string | null
  side: 'front' | 'back' | null
  corner: PrintZoneCorner
  sizePct: number
}

export interface TextLayer {
  id: string
  side: 'front' | 'back' | null
  text: string
  xPct: number
  yPct: number
  fontFamily: string
  fontSizePct: number
  bold: boolean
  italic: boolean
  underline: boolean
  color: string
  shadow: 'off' | 'black' | 'white'
  visible: boolean
  printZoneCorner: PrintZoneCorner | null
  printZonePreviousXPct?: number
  printZonePreviousYPct?: number
  printZonePreviousFontSizePct?: number
}

export interface Revision {
  url: string
  label: string
  transparent: boolean
  generationId?: string | null
}

export interface BackgroundPreset {
  id: string
  name: string
  src: string
}

export interface EmblemPreset extends BackgroundPreset {
  thumbSrc: string
}

export interface SavedCustomBackground {
  id: string
  resultUrl: string
  thumbUrl: string
  label: string
  value: string
}

export interface FontOption {
  value: string
  label: string
  url?: string
}

export interface MockupPlacement {
  xPct: number
  yPct: number
  scale: number
}
