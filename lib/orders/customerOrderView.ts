import { sanitizeBriefImageUrl } from '@/lib/email/safeImageUrl'
import { orderItemDownloadLinks, PAID_ORDER_STATUSES } from '@/lib/shop/downloadArtwork'
import { getStorefrontProductsByIds } from '@/lib/supabase/queries/products'
import type { Order, OrderStatus } from '@/types/order'
import { shippingLabel } from '@/lib/shop/shipping'

export type CustomerOrderItemView = {
  id: string
  name: string
  details: string
  quantity: number
  lineTotal: number
  imageUrl: string | null
  downloads: Array<{ label: string; url: string }>
}

export type CustomerOrderTracking = {
  carrier: string | null
  number: string
  url: string | null
}

export type CustomerOrderView = {
  number: string
  status: OrderStatus
  statusLabel: string
  statusMessage: string
  placedAt: string
  shippedAt: string | null
  deliveredAt: string | null
  items: CustomerOrderItemView[]
  shipping: { label: string; amount: number } | null
  discount: number
  discountCode: string | null
  total: number
  giftCard: number
  refunded: number
  tracking: CustomerOrderTracking[]
}

const STATUS_COPY: Partial<Record<OrderStatus, { label: string; message: string }>> = {
  paid: { label: 'Confirmed', message: 'Payment received. Your order is being prepared for print.' },
  awaiting_artwork: {
    label: 'Designing',
    message: 'Our designer is working on your illustration. It goes to print once it is ready.',
  },
  in_production: { label: 'In production', message: 'Your order is being printed.' },
  shipped: { label: 'Shipped', message: 'Your order is on its way.' },
  delivered: { label: 'Delivered', message: 'Your order has been delivered.' },
  fulfillment_failed: {
    label: 'Delayed',
    message: "We hit a problem producing your order and we're looking into it. We'll be in touch.",
  },
  refunded: { label: 'Refunded', message: 'This order has been refunded.' },
}


export function parseOrderNumber(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const cleaned = input.trim().replace(/^#/, '').replace(/\s+/g, '').toLowerCase()
  if (/^\d{1,7}$/.test(cleaned)) return cleaned
  const match = /^([0-9a-f]{8})(?:-[0-9a-f-]*)?$/.exec(cleaned)
  return match ? match[1] : null
}

export function matchesOrderNumber(order: { id: string; orderNumber: number | null }, parsed: string): boolean {
  return /^\d{1,7}$/.test(parsed) ? String(order.orderNumber) === parsed : order.id.startsWith(parsed)
}

function safeHttpsUrl(value: string | null | undefined) {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

function trackingFor(order: Order): CustomerOrderTracking[] {
  const fromShipments = order.shipments
    .filter((shipment) => shipment.trackingNumber)
    .map((shipment) => ({
      carrier: shipment.carrier || null,
      number: shipment.trackingNumber,
      url: safeHttpsUrl(shipment.trackingUrl),
    }))
  if (fromShipments.length > 0) return fromShipments
  if (!order.trackingNumber) return []
  return [
    {
      carrier: order.trackingCarrier,
      number: order.trackingNumber,
      url: safeHttpsUrl(order.trackingUrl),
    },
  ]
}

function toView(order: Order, names: Map<string, string>): CustomerOrderView {
  const isPaid = PAID_ORDER_STATUSES.includes(order.status)
  const copy = STATUS_COPY[order.status] ?? { label: order.status, message: '' }
  return {
    number: order.orderNumber ? String(order.orderNumber) : order.id.slice(0, 8).toUpperCase(),
    status: order.status,
    statusLabel: copy.label,
    statusMessage: copy.message,
    placedAt: order.paidAt ?? order.createdAt,
    shippedAt: order.shippedAt,
    deliveredAt: order.deliveredAt,
    items: (order.items ?? []).map((item) => ({
      id: item.id,
      name: names.get(item.productId) ?? 'Item',
      details: [
        item.color,
        `Size ${item.size}`,
        item.illustrationMode === 'designer' ? 'Designer illustration' : null,
      ]
        .filter(Boolean)
        .join(' · '),
      quantity: item.quantity,
      lineTotal: item.lineTotal,
      imageUrl:
        sanitizeBriefImageUrl(item.customization?.thumbnailUrl) ??
        sanitizeBriefImageUrl(item.frontArtworkUrl) ??
        sanitizeBriefImageUrl(item.backArtworkUrl) ??
        null,
      downloads: isPaid ? orderItemDownloadLinks(item, order.stripeSessionId) : [],
    })),
    shipping:
      order.amountShipping > 0 || order.shippingMethod === 'express'
        ? { label: shippingLabel(order.shippingMethod), amount: order.amountShipping }
        : null,
    discount: order.amountDiscount,
    discountCode: order.discountCode,
    total: order.total - order.amountDiscount,
    giftCard: order.giftCardAmount,
    refunded: order.amountRefunded,
    tracking: trackingFor(order),
  }
}

export async function toCustomerOrderViews(orders: Order[]): Promise<CustomerOrderView[]> {
  const ids = Array.from(new Set(orders.flatMap((order) => (order.items ?? []).map((item) => item.productId))))
  const { data } = await getStorefrontProductsByIds(ids)
  const names = new Map((data ?? []).map((product) => [product.id, product.name]))
  return orders.map((order) => toView(order, names))
}
