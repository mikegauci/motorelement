import type { CartItem, CartLineKind } from '@/hooks/useCart'
import { cartItemOppositeSideFeeCents } from '@/lib/shop/oppositeSide'
import { bundleAllows, discountedPrice, effectivePercent, type CartOfferSettings } from '@/lib/offers/settings'
import type { UpsellCatalog } from '@/types/upsell'

export const UPSELL_PRODUCT_TYPES = ['hoodie', 'mug', 't-shirt', 'poster', 'canvas'] as const
export const UPSELL_DISMISS_KEY = 'motorelement-upsell-dismissed'

export const BRAND_TEE_PRODUCT_SLUG = 'custom-car-t-shirt'
export const BRAND_TEE_NAME = 'Motor Element Tee'
export const BRAND_TEE_LIST_PRICE_CENTS = 3500
export const BRAND_TEE_DESIGNS = ['Original', 'Retro Cursive', 'Voyager', 'Thunder']
export const BRAND_TEE_POSITIONS = ['Front center', 'Top right']
export const BRAND_TEE_COLORS = ['Black', 'White', 'Dark Heather', 'Navy'] as const
export const BRAND_TEE_SIZES = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL'] as const

export function bundleLabel(percent: number) {
  return `Bundle · ${percent}% off`
}

export function brandTeePrice(offers: CartOfferSettings) {
  return discountedPrice(BRAND_TEE_LIST_PRICE_CENTS, effectivePercent(offers.brandTee))
}

export function bundleUnitPrice(listPrice: number, offers: CartOfferSettings) {
  return discountedPrice(listPrice, effectivePercent(offers.bundle))
}

export function brandTeeColor(value: unknown): (typeof BRAND_TEE_COLORS)[number] | null {
  if (typeof value !== 'string') return null
  const wanted = value.trim().toLowerCase()
  return BRAND_TEE_COLORS.find((color) => color.toLowerCase() === wanted) ?? null
}

type TeeOptions = Pick<CartItem, 'teeDesign' | 'teePosition'>

export function brandTeeLabel({ teeDesign = BRAND_TEE_DESIGNS[0], teePosition = BRAND_TEE_POSITIONS[0] }: TeeOptions) {
  return `${teeDesign} · ${teePosition}`
}

export function brandTeePrintPath(color: string, {
  teeDesign = BRAND_TEE_DESIGNS[0],
  teePosition = BRAND_TEE_POSITIONS[0],
}: TeeOptions): string | null {
  const resolved = brandTeeColor(color)
  if (!resolved || !BRAND_TEE_DESIGNS.includes(teeDesign) || !BRAND_TEE_POSITIONS.includes(teePosition)) return null
  const design = teeDesign.toLowerCase().replaceAll(' ', '-')
  const position = teePosition === 'Top right' ? 'right' : 'center'
  return `/brand-tee/${design}-${position}-${resolved === 'White' ? 'white' : 'black'}.png`
}

export function cartItemKey(item: TeeOptions & Pick<CartItem, 'productId' | 'size' | 'color' | 'lineKind' | 'bundleSourceRef' | 'listing'>) {
  return [item.productId, item.size, item.color ?? '', item.lineKind ?? 'standard', item.lineKind === 'brand' ? brandTeeLabel(item) : item.listing?.slug ?? item.bundleSourceRef ?? ''].join('::')
}

export function cartLineKey(item: Parameters<typeof cartItemKey>[0] & Pick<CartItem, 'lineId'>) {
  return item.lineId ?? cartItemKey(item)
}

export function designRef(item: CartItem): string | null {
  if (item.lineKind) return null
  return item.illustrationMode === 'designer'
    ? (item.customerPhotoUrl ?? null)
    : (item.artworkUrl ?? null)
}

function isBundleAnchoredBy(item: CartItem, items: CartItem[], offers: CartOfferSettings) {
  return bundleAllows(offers, item.productId) && offers.bundle.percent > 0 && items.some(
    (anchor) =>
      !anchor.lineKind &&
      anchor.type !== item.type &&
      designRef(anchor) === item.bundleSourceRef,
  )
}

export function effectiveUnitPrice(item: CartItem, items: CartItem[], offers: CartOfferSettings) {
  if (item.lineKind === 'brand') return brandTeePrice(offers)
  const listPrice = item.price + cartItemOppositeSideFeeCents(item)
  if (item.lineKind === 'bundle') {
    return isBundleAnchoredBy(item, items, offers) ? bundleUnitPrice(listPrice, offers) : listPrice
  }
  return listPrice
}

export function isBundleApplied(item: CartItem, items: CartItem[], offers: CartOfferSettings) {
  return item.lineKind === 'bundle' && isBundleAnchoredBy(item, items, offers)
}

export function cartBundleSavingsCents(items: CartItem[], offers: CartOfferSettings) {
  return items.reduce((sum, item) => {
    if (!isBundleApplied(item, items, offers)) return sum
    const listPrice = item.price + cartItemOppositeSideFeeCents(item)
    return sum + (listPrice - effectiveUnitPrice(item, items, offers)) * item.quantity
  }, 0)
}

export function hasBrandTee(items: CartItem[]) {
  return items.some((item) => item.lineKind === 'brand')
}

export function lineKindOf(value: unknown): CartLineKind | undefined {
  return value === 'bundle' || value === 'brand' ? value : undefined
}

export function formatCents(cents: number) {
  return `$${(cents / 100).toFixed(2)}`
}

export function applyCartOffers(catalog: UpsellCatalog, offers: CartOfferSettings): UpsellCatalog {
  const { bundle, brandTee } = offers;
  const products = !bundle.enabled
    ? []
    : bundle.productIds === null
      ? catalog.products
      : bundle.productIds.flatMap((id) => catalog.products.filter((p) => p.id === id));
  return {
    products,
    brandTee:
      brandTee.enabled && catalog.brandTee ? { ...catalog.brandTee, price: brandTeePrice(offers) } : null,
    offers,
  };
}
