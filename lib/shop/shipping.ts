import { SHIPPING_COUNTRIES } from '@/lib/shop/siteInfo'

export type ShippingMethod = 'standard' | 'express'
export type ShippingCountry = (typeof SHIPPING_COUNTRIES)[number]['code']

export const STANDARD_SHIPPING_CENTS = 599
const EXPRESS_SHIPPING_CENTS = 1299
export const CANADA_SHIPPING_CENTS = 999
export const EUROPE_SHIPPING_CENTS = 899
export const REST_OF_WORLD_SHIPPING_CENTS = 1099
const STANDARD_SHIPPING_CENTS_BY_COUNTRY: Record<ShippingCountry, number> = {
  US: STANDARD_SHIPPING_CENTS,
  CA: CANADA_SHIPPING_CENTS,
  GB: EUROPE_SHIPPING_CENTS,
  IE: EUROPE_SHIPPING_CENTS,
  DE: EUROPE_SHIPPING_CENTS,
  FR: EUROPE_SHIPPING_CENTS,
  IT: EUROPE_SHIPPING_CENTS,
  ES: EUROPE_SHIPPING_CENTS,
  PT: EUROPE_SHIPPING_CENTS,
  NL: EUROPE_SHIPPING_CENTS,
  BE: EUROPE_SHIPPING_CENTS,
  AT: EUROPE_SHIPPING_CENTS,
  SE: EUROPE_SHIPPING_CENTS,
  DK: EUROPE_SHIPPING_CENTS,
  FI: EUROPE_SHIPPING_CENTS,
  MT: EUROPE_SHIPPING_CENTS,
  AU: REST_OF_WORLD_SHIPPING_CENTS,
  NZ: REST_OF_WORLD_SHIPPING_CENTS,
  CH: EUROPE_SHIPPING_CENTS,
  NO: EUROPE_SHIPPING_CENTS,
}

const STANDARD_SHIPPING_LABEL = 'Standard shipping'
const EXPRESS_SHIPPING_LABEL = 'Express shipping'

export const STANDARD_SHIPPING_ESTIMATE = 'About 1 to 2 weeks'
export const EXPRESS_SHIPPING_ESTIMATE = 'Under 1 week · 3 to 6 business days'

export const EXPRESS_SHIPPING_COUNTRY = 'US'
const EXPRESS_PRODUCT_TYPE = 't-shirt'

export const EXPRESS_DESIGNER_NOTE =
  'Designer artwork takes 1 to 2 days before printing starts, on top of the express delivery time.'

export function isShippingMethod(value: unknown): value is ShippingMethod {
  return value === 'standard' || value === 'express'
}

export function toShippingCountry(value: unknown): ShippingCountry | null {
  return SHIPPING_COUNTRIES.find(({ code }) => code === value)?.code ?? null
}

export function shippingCents(method: ShippingMethod, country?: ShippingCountry) {
  if (method === 'express') return EXPRESS_SHIPPING_CENTS
  return country ? STANDARD_SHIPPING_CENTS_BY_COUNTRY[country] : STANDARD_SHIPPING_CENTS
}

export function shippingLabel(method: ShippingMethod) {
  return method === 'express' ? EXPRESS_SHIPPING_LABEL : STANDARD_SHIPPING_LABEL
}

export function isExpressEligible(productTypes: string[]) {
  return (
    productTypes.length > 0 &&
    productTypes.every((type) => type === EXPRESS_PRODUCT_TYPE)
  )
}
