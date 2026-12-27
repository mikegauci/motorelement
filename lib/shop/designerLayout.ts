import type { PrintSide } from './oppositeSide'

export interface DesignerText {
  text: string
  style?: string
  color?: string
  corner?: string
}

export interface DesignerLogo {
  url?: string
  label?: string
  corner?: string
}

export interface DesignerSide {
  previewUrl?: string
  texts?: DesignerText[]
  logo?: DesignerLogo
}

export interface DesignerSecondCar {
  photoUrl?: string
  notes?: string
  aiArtworkUrl?: string
  sameCar?: boolean
  smallCar: 'first' | 'second'
}

export interface DesignerLayout {
  front?: DesignerSide
  back?: DesignerSide
  secondCar?: DesignerSecondCar
}

export const PRINT_SIDES: PrintSide[] = ['front', 'back']

export function designerSideHasContent(side: DesignerSide | undefined) {
  return !!side?.logo || !!side?.texts?.some((item) => item.text.trim())
}

function carOnSide(layout: DesignerLayout, side: PrintSide, artworkSide: PrintSide) {
  if (!layout.secondCar) return side === artworkSide ? 'Car' : null
  if (layout.secondCar.sameCar) return side === artworkSide ? 'Large car' : 'Same car, small'
  const small = side !== artworkSide
  const isFirst = (layout.secondCar.smallCar === 'first') === small
  return `${isFirst ? 'First' : 'Second'} car, ${small ? 'small' : 'large'}`
}

export function designerSideLines(layout: DesignerLayout, side: PrintSide, artworkSide: PrintSide) {
  const content = layout[side]
  const lines: Array<{ label: string; value: string }> = []
  const car = carOnSide(layout, side, artworkSide)
  if (car) lines.push({ label: 'Artwork', value: car })
  for (const item of content?.texts ?? []) {
    if (!item.text.trim()) continue
    const details = [item.style, item.color, item.corner ? `${item.corner} corner` : 'placed freely, see picture']
    lines.push({ label: 'Text', value: `“${item.text.trim()}” (${details.filter(Boolean).join(', ')})` })
  }
  if (content?.logo) {
    const details = [content.logo.label, content.logo.corner && `${content.logo.corner} corner`]
    lines.push({ label: 'Logo', value: details.filter(Boolean).join(', ') || 'See picture' })
  }
  return lines
}

export function largeCarDesign<
  T extends {
    artworkSide?: PrintSide
    customerPhotoUrl?: string
    customerNotes?: string
    aiArtworkUrl?: string
    designerLayout?: DesignerLayout
  },
>(item: T) {
  const layout = item.designerLayout
  if (!layout) return null
  const second = layout.secondCar
  const secondIsLarge = !!second && !second.sameCar && second.smallCar === 'first'
  const main = layout[item.artworkSide ?? 'front']
  return {
    customerPhotoUrl: secondIsLarge ? second.photoUrl : item.customerPhotoUrl,
    customerNotes: secondIsLarge ? second.notes : item.customerNotes,
    aiArtworkUrl: secondIsLarge ? second.aiArtworkUrl : item.aiArtworkUrl,
    designerLayout: main ? { front: main } : {},
  }
}
