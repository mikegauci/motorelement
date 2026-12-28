import { splitListingFee } from '@/lib/customersCorner/fees'
import { getResend, reportEmailFailure } from './resend'
import {
  button,
  detailsTable,
  emailFrom,
  escapeHtml,
  formatPrice,
  image,
  renderLayout,
  sectionHeading,
  siteUrl,
} from './layout'
import { sanitizeBriefImageUrl } from './safeImageUrl'
import { awaitsPrintifyApproval } from '@/lib/orders/approval'
import { orderRef } from '@/lib/orders/orderRef'
import { shippingLabel } from '@/lib/shop/shipping'
import { getOrderById } from '@/lib/supabase/queries/orders'
import { getStorefrontProductsByIds } from '@/lib/supabase/queries/products'
import type { Order } from '@/types/order'

function nextStep(order: Order) {
  if (order.combinedShipping) return 'It ships with the original order.'
  if (order.status === 'awaiting_artwork') return 'Upload and approve the designer artwork.'
  if (order.status === 'fulfillment_failed') return 'Printify rejected it. Open the order and retry.'
  if (awaitsPrintifyApproval(order)) return 'Check the artwork, then approve it in Printify.'
  return 'Open the order to check it.'
}

export function renderNewOrderAlert(order: Order, productNames: Map<string, string>) {
  const ref = orderRef(order)
  const paid = formatPrice(order.total - order.amountDiscount)
  const url = `${siteUrl()}/admin/orders/${order.id}`
  const step = nextStep(order)
  const heading = `New order ${ref} · ${paid}`
  const rows: Array<[string, string]> = [
    ['Customer', order.shippingAddress?.name || order.customerEmail || 'Unknown'],
    ['Country', order.shippingAddress?.country ?? 'Unknown'],
    ['Shipping', shippingLabel(order.shippingMethod)],
    ...(order.discountCode ? [['Discount code', order.discountCode] as [string, string]] : []),
    ...(order.giftCardAmount > 0
      ? [['Gift card', `${formatPrice(order.giftCardAmount)} of the total`] as [string, string]]
      : []),
    ['Next step', step],
  ]
  const items = (order.items ?? []).map((item) => ({
    title: [item.customization?.listing?.name ?? productNames.get(item.productId) ?? 'Custom item', item.size, item.color, `× ${item.quantity}`]
      .filter(Boolean)
      .join(' · '),
    designer: item.illustrationMode === 'designer',
    fee: splitListingFee(item).listingFee,
    imageUrl:
      sanitizeBriefImageUrl(item.customization?.thumbnailUrl) ??
      sanitizeBriefImageUrl(item.frontArtworkUrl) ??
      sanitizeBriefImageUrl(item.backArtworkUrl),
  }))

  const html = renderLayout({
    preheader: step,
    eyebrow: 'New order',
    heading,
    bodyHtml: [
      detailsTable(rows.map(([label, value]) => [label, escapeHtml(value)])),
      `<div style="margin-top:20px;">${button('Open order', url)}</div>`,
      ...items.map((item) =>
        [
          sectionHeading(item.designer ? `${item.title} · Designer` : item.title),
          item.fee ? detailsTable([[escapeHtml(item.fee.label), formatPrice(item.fee.amount)]]) : '',
          item.imageUrl ? image(item.imageUrl, item.title) : '',
        ].join('')
      ),
    ].join(''),
    footerText: 'Sent for every paid order on the website.',
  })
  const text = [
    heading,
    '',
    ...rows.map(([label, value]) => `${label}: ${value}`),
    '',
    ...items.map((item) => `- ${item.title}${item.designer ? ' · Designer' : ''}${item.fee ? ` · ${item.fee.label} ${formatPrice(item.fee.amount)}` : ''}`),
    '',
    url,
  ].join('\n')
  return { subject: heading, html, text }
}

export async function sendNewOrderAlert(orderId: string): Promise<void> {
  const to = process.env.ADMIN_ALERT_EMAIL
  if (!to) return
  try {
    const { data: order, error } = await getOrderById(orderId)
    if (error || !order) throw new Error(error ?? 'Order not found')
    const { data: products } = await getStorefrontProductsByIds(
      Array.from(new Set((order.items ?? []).map((item) => item.productId)))
    )
    const names = new Map((products ?? []).map((product) => [product.id, product.name]))
    const rendered = renderNewOrderAlert(order, names)
    const { error: sendError } = await getResend().emails.send(
      {
        from: emailFrom(),
        to: [to],
        ...rendered,
        tags: [{ name: 'type', value: 'new_order_alert' }],
      },
      { idempotencyKey: `new-order-alert/${orderId}` }
    )
    if (sendError) throw new Error(sendError.message)
  } catch (err) {
    console.error('[new-order-alert] send failed', orderId, err instanceof Error ? err.message : err)
    await reportEmailFailure('new_order_alert', err)
  }
}
