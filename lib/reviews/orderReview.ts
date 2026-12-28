import { requireServiceClient } from '@/lib/supabase/storage'
import { getOrderById } from '@/lib/supabase/queries/orders'
import { getStorefrontProductsByIds } from '@/lib/supabase/queries/products'
import { orderItemImage, orderItemPreview } from '@/lib/orders/itemImage'
import { BRAND_TEE_NAME } from '@/lib/shop/upsells'
import type { Order } from '@/types/order'
import type { Product } from '@/types/product'

const REVIEWABLE_STATUSES = ['shipped', 'delivered'] as const

interface ReviewableOrder {
  order: Order
  firstName: string
  productNames: string[]
  thumbnailUrl: string | null
  reviewed: boolean
  eligible: boolean
}

export function firstNameFrom(fullName: string | null | undefined) {
  const first = fullName?.trim().split(/\s+/)[0] ?? ''
  return first.slice(0, 40)
}

export function isReviewableOrder(order: Order) {
  return (
    order.channel !== 'etsy' &&
    (REVIEWABLE_STATUSES as readonly string[]).includes(order.status) &&
    order.amountRefunded === 0
  )
}

export async function orderHasReview(orderId: string) {
  const { data, error } = await requireServiceClient()
    .from('reviews')
    .select('id')
    .eq('order_id', orderId)
    .limit(1)
  if (error) throw new Error(`review lookup: ${error.message}`)
  return (data?.length ?? 0) > 0
}

async function orderProducts(order: Order) {
  const { data } = await getStorefrontProductsByIds(
    Array.from(new Set((order.items ?? []).map((item) => item.productId)))
  )
  return data ?? []
}

function orderProductNames(order: Order, products: Product[]) {
  const names = new Map(products.map((product) => [product.id, product.name]))
  return Array.from(
    new Set(
      (order.items ?? []).map((item) =>
        item.customization?.lineKind === 'brand' ? BRAND_TEE_NAME : item.customization?.listing?.name ?? names.get(item.productId) ?? 'Custom item'
      )
    )
  )
}

function orderThumbnail({ items = [] }: Order, products: Product[]) {
  const item = items.find(orderItemPreview) ?? items.find((candidate) => orderItemImage(candidate, products))
  return item ? orderItemImage(item, products) : null
}

export async function loadReviewableOrder(orderId: string): Promise<ReviewableOrder | null> {
  const { data: order, error } = await getOrderById(orderId)
  if (error) throw new Error(`order lookup: ${error}`)
  if (!order) return null
  const [products, reviewed] = await Promise.all([orderProducts(order), orderHasReview(order.id)])
  return {
    order,
    firstName: firstNameFrom(order.shippingAddress?.name),
    productNames: orderProductNames(order, products),
    thumbnailUrl: orderThumbnail(order, products),
    reviewed,
    eligible: isReviewableOrder(order),
  }
}

export function reviewProductLabel(productNames: string[]) {
  return productNames.length === 1 ? productNames[0] : null
}
