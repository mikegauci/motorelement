import type { CartItem, CartLineKind } from '@/hooks/useCart'

export const BUNDLE_DISCOUNT_PERCENT = 15
export const BUNDLE_LABEL = `Bundle · ${BUNDLE_DISCOUNT_PERCENT}% off`
export const UPSELL_PRODUCT_TYPES = ['hoodie', 'mug', 't-shirt'] as const
export const UPSELL_DISMISS_KEY = 'motorelement-upsell-dismissed'

export const BRAND_TEE_PRODUCT_SLUG = 'classic-tee'
export const BRAND_TEE_NAME = 'Motor Element Tee'
export const BRAND_TEE_PRICE_CENTS = 3500
export const BRAND_TEE_COLORS = ['Black', 'White'] as const
export const BRAND_TEE_SIZES = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL'] as const

const BRAND_TEE_PRINT_PATHS: Record<(typeof BRAND_TEE_COLORS)[number], string> = {
  Black: 'product-images/brand/motor-element-tee-white-ink.png',
  White: 'product-images/brand/motor-element-tee-black-ink.png',
}

export function bundleUnitPrice(listPrice: number) {
  return listPrice - Math.round((listPrice * BUNDLE_DISCOUNT_PERCENT) / 100)
}

export function brandTeeColor(value: unknown): (typeof BRAND_TEE_COLORS)[number] | null {
  if (typeof value !== 'string') return null
  const wanted = value.trim().toLowerCase()
  return BRAND_TEE_COLORS.find((color) => color.toLowerCase() === wanted) ?? null
}

export function brandTeePrintUrl(color: string): string | null {
  const resolved = brandTeeColor(color)
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!resolved || !base) return null
  return `${base.replace(/\/$/, '')}/storage/v1/object/public/${BRAND_TEE_PRINT_PATHS[resolved]}`
}

export function cartItemKey(item: Pick<CartItem, 'productId' | 'size' | 'color' | 'lineKind' | 'bundleSourceRef'>) {
  return [item.productId, item.size, item.color ?? '', item.lineKind ?? 'standard', item.bundleSourceRef ?? ''].join('::')
}

export function designRef(item: CartItem): string | null {
  if (item.lineKind) return null
  return item.illustrationMode === 'designer'
    ? (item.customerPhotoUrl ?? null)
    : (item.artworkUrl ?? null)
}

function isBundleAnchoredBy(item: CartItem, items: CartItem[]) {
  return items.some(
    (anchor) =>
      !anchor.lineKind &&
      anchor.type !== item.type &&
      designRef(anchor) === item.bundleSourceRef,
  )
}

export function effectiveUnitPrice(item: CartItem, items: CartItem[]) {
  if (item.lineKind === 'bundle') {
    return isBundleAnchoredBy(item, items) ? bundleUnitPrice(item.price) : item.price
  }
  return item.price
}

export function isBundleApplied(item: CartItem, items: CartItem[]) {
  return item.lineKind === 'bundle' && isBundleAnchoredBy(item, items)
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
