import { designerSideHasContent, type DesignerLayout } from './designerLayout'

export const OPPOSITE_SIDE_PRICE_CENTS = 800

const OPPOSITE_SIDE_PRODUCT_TYPES = ['t-shirt', 'hoodie']

export type PrintSide = 'front' | 'back'

export function oppositeSideEligible(productType: string | null | undefined) {
  return !!productType && OPPOSITE_SIDE_PRODUCT_TYPES.includes(productType)
}

export function formatOppositeSideFee(feeCents = OPPOSITE_SIDE_PRICE_CENTS) {
  return `+$${(feeCents / 100).toFixed(0)}`
}

export function oppositeSideLabel(side: PrintSide, feeCents?: number) {
  return `${side === 'back' ? 'Back' : 'Front'} print ${formatOppositeSideFee(feeCents)}`
}

export function otherSide(side: PrintSide): PrintSide {
  return side === 'front' ? 'back' : 'front'
}

export function designerOppositeSide(item: {
  artworkSide?: PrintSide
  textPlacement?: 'same' | 'opposite'
  requestedText?: string
  textCorner?: string
  cornerImageUrl?: string
  cornerImageSide?: PrintSide
  designerLayout?: DesignerLayout
}): PrintSide | null {
  const opposite = otherSide(item.artworkSide ?? 'front')
  if (item.designerLayout) {
    return item.designerLayout.secondCar || designerSideHasContent(item.designerLayout[opposite]) ? opposite : null
  }
  const textSide = item.textPlacement === 'opposite' ? opposite : null
  const cornerImageSide = item.cornerImageUrl ? (item.cornerImageSide ?? textSide) : null
  const hasText = !!item.requestedText?.trim() || !!item.textCorner?.trim()
  return (hasText && textSide) || cornerImageSide === opposite ? opposite : null
}

export function cartItemOppositeSide(item: {
  type: string
  lineKind?: string
  illustrationMode?: 'ai' | 'designer'
  artworkSide?: PrintSide
  artworkUrl?: string
  textArtworkUrl?: string
  textArtworkSide?: PrintSide
  textPlacement?: 'same' | 'opposite'
  requestedText?: string
  textCorner?: string
  cornerImageUrl?: string
  cornerImageSide?: PrintSide
  designerLayout?: DesignerLayout
}): PrintSide | null {
  if (item.lineKind === 'brand' || !oppositeSideEligible(item.type)) return null
  if (item.illustrationMode === 'designer') return designerOppositeSide(item)
  const artworkSide = item.artworkSide ?? 'front'
  if (!item.artworkUrl || !item.textArtworkUrl || !item.textArtworkSide) return null
  return item.textArtworkSide === artworkSide ? null : item.textArtworkSide
}

export function cartItemOppositeSideFeeCents(item: Parameters<typeof cartItemOppositeSide>[0]) {
  return cartItemOppositeSide(item) ? OPPOSITE_SIDE_PRICE_CENTS : 0
}
