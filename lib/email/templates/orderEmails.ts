import {
  button,
  detailsTable,
  escapeHtml,
  footerLink,
  formatPrice,
  link,
  mutedParagraph,
  paragraph,
  renderLayout,
  sectionHeading,
  siteUrl,
} from '../layout'
import { orderRef } from '@/lib/orders/orderRef'
import type { OrderShippingAddress, OrderShippingMethod } from '@/types/order'
import { EXPRESS_DESIGNER_NOTE, shippingLabel } from '@/lib/shop/shipping'

export type OrderEmailType =
  | 'order_confirmation'
  | 'designer_order_received'
  | 'order_shipped'
  | 'order_delivered'
  | 'order_refunded'
  | 'fulfillment_problem'

export interface OrderEmailItem {
  name: string
  size: string
  color: string | null
  quantity: number
  lineTotal: number
  listingFee?: { label: string; amount: number } | null
  thumbnailUrl: string | null
  designer: boolean
  designerPriority: boolean
  downloads: Array<{ label: string; url: string }>
}

export interface OrderEmailData {
  orderId: string
  orderNumber: number | null
  customerName: string | null
  total: number
  discount: { code: string | null; amount: number } | null
  shipping: { method: OrderShippingMethod; amount: number } | null
  items: OrderEmailItem[]
  shippingAddress: OrderShippingAddress | null
  orderUrl: string | null
  tracking: { carrier: string | null; number: string | null; url: string | null } | null
  giftCard?: number
  refundAmount: number | null
  giftCardRefunded?: number
}

interface RenderedEmail {
  subject: string
  html: string
  text: string
}

function orderNumber(data: { orderId: string; orderNumber: number | null }) {
  return orderRef({ id: data.orderId, orderNumber: data.orderNumber })
}

function greeting(data: OrderEmailData) {
  const first = data.customerName?.trim().split(/\s+/)[0]
  return first ? `Hi ${first},` : 'Hi there,'
}

function itemMeta(item: OrderEmailItem) {
  return [item.size, item.color, item.quantity > 1 ? `Qty ${item.quantity}` : null]
    .filter(Boolean)
    .join(' · ')
}

function listingFeeRowHtml({ listingFee }: OrderEmailItem) {
  return listingFee
    ? `<tr><td colspan="2" style="padding:0 0 12px;font-size:14px;color:#1A1A1A;">${escapeHtml(listingFee.label)}</td><td style="padding:0 0 12px 12px;text-align:right;font-size:14px;color:#1A1A1A;white-space:nowrap;">${formatPrice(listingFee.amount)}</td></tr>`
    : ''
}

function itemRowHtml(item: OrderEmailItem, withDownloads: boolean) {
  const thumb = item.thumbnailUrl
    ? `<img src="${escapeHtml(item.thumbnailUrl)}" width="88" height="88" alt="${escapeHtml(item.name)}" style="display:block;width:88px;height:88px;object-fit:cover;border-radius:6px;border:1px solid #E5E7EB;background:#F3F4F6;" />`
    : `<div style="width:88px;height:88px;border-radius:6px;background:#F3F4F6;border:1px solid #E5E7EB;"></div>`
  const designerNote = item.designer
    ? `<div style="margin-top:4px;font-size:12px;color:#DC2626;">Hand-illustrated by our designer${item.designerPriority ? ' · priority' : ''}</div>`
    : ''
  const downloads =
    withDownloads && item.downloads.length
      ? `<div style="margin-top:8px;font-size:13px;">HQ artwork: ${item.downloads
          .map((d) => link(d.label, d.url))
          .join(' · ')}</div>`
      : ''
  return `<tr>
<td style="padding:12px 16px 12px 0;vertical-align:top;width:88px;">${thumb}</td>
<td style="padding:12px 0;vertical-align:top;">
<div style="font-size:15px;font-weight:600;color:#0A0A0A;">${escapeHtml(item.name)}</div>
<div style="margin-top:2px;font-size:13px;color:#6B7280;">${escapeHtml(itemMeta(item))}</div>
${designerNote}${downloads}
</td>
<td style="padding:12px 0 12px 12px;vertical-align:top;text-align:right;font-size:14px;color:#1A1A1A;white-space:nowrap;">${formatPrice(item.lineTotal)}</td>
</tr>${listingFeeRowHtml(item)}`
}

function discountLabel(discount: { code: string | null }) {
  return discount.code ? `Discount (${discount.code})` : 'Discount'
}

function paymentRows(data: OrderEmailData): Array<[string, string]> {
  if (!data.giftCard) return []
  return [
    ['Paid with gift card', formatPrice(data.giftCard)],
    ['Paid by card', formatPrice(data.total - data.giftCard)],
  ]
}

function itemsHtml(data: OrderEmailData, withDownloads: boolean, withTotal: boolean) {
  const rows = data.items.map((item) => itemRowHtml(item, withDownloads)).join('')
  const shipping =
    withTotal && data.shipping
      ? `<tr><td colspan="2" style="padding:14px 0 0;border-top:1px solid #E5E7EB;font-size:14px;color:#1A1A1A;">${escapeHtml(shippingLabel(data.shipping.method))}</td><td style="padding:14px 0 0;border-top:1px solid #E5E7EB;text-align:right;font-size:14px;color:#1A1A1A;">${formatPrice(data.shipping.amount)}</td></tr>`
      : ''
  const discount =
    withTotal && data.discount
      ? `<tr><td colspan="2" style="padding:14px 0 0;border-top:1px solid #E5E7EB;font-size:14px;color:#1A1A1A;">${escapeHtml(discountLabel(data.discount))}</td><td style="padding:14px 0 0;border-top:1px solid #E5E7EB;text-align:right;font-size:14px;color:#1A1A1A;">−${formatPrice(data.discount.amount)}</td></tr>`
      : ''
  const total = withTotal
    ? `${shipping}${discount}<tr><td colspan="2" style="padding:14px 0 0;border-top:1px solid #E5E7EB;font-size:14px;font-weight:600;color:#0A0A0A;">Total</td><td style="padding:14px 0 0;border-top:1px solid #E5E7EB;text-align:right;font-size:14px;font-weight:600;color:#0A0A0A;">${formatPrice(data.total)}</td></tr>${paymentRows(data)
        .map(
          ([label, value]) =>
            `<tr><td colspan="2" style="padding:8px 0 0;font-size:14px;color:#6B7280;">${label}</td><td style="padding:8px 0 0;text-align:right;font-size:14px;color:#6B7280;">${value}</td></tr>`
        )
        .join('')}`
    : ''
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">${rows}${total}</table>`
}

function expressNote(data: OrderEmailData) {
  if (data.shipping?.method !== 'express') return null
  const designer = data.items.some((item) => item.designer)
  return designer
    ? `You chose express shipping, so delivery takes under a week once your order is printed. ${EXPRESS_DESIGNER_NOTE}`
    : 'You chose express shipping, so your order should arrive in under a week.'
}

function addressLines(address: OrderShippingAddress) {
  return [
    address.name,
    address.line1,
    address.line2,
    [address.city, address.state, address.postalCode].filter(Boolean).join(', '),
    address.country,
  ].filter((line): line is string => Boolean(line && line.trim()))
}

function addressHtml(address: OrderShippingAddress | null) {
  if (!address) return ''
  return `${sectionHeading('Shipping to')}<p style="margin:0;font-size:14px;line-height:1.6;color:#1A1A1A;">${addressLines(address)
    .map(escapeHtml)
    .join('<br />')}</p>`
}

function itemsText(data: OrderEmailData, withDownloads: boolean, withTotal: boolean) {
  const lines: string[] = []
  for (const item of data.items) {
    lines.push(`- ${item.name} (${itemMeta(item)}) ${formatPrice(item.lineTotal)}`)
    if (item.listingFee) lines.push(`  ${item.listingFee.label}: ${formatPrice(item.listingFee.amount)}`)
    if (item.designer) lines.push(`  Hand-illustrated by our designer${item.designerPriority ? ' (priority)' : ''}`)
    if (withDownloads) {
      for (const d of item.downloads) lines.push(`  HQ artwork, ${d.label}: ${d.url}`)
    }
  }
  if (withTotal && data.shipping) {
    lines.push(`${shippingLabel(data.shipping.method)}: ${formatPrice(data.shipping.amount)}`)
  }
  if (withTotal && data.discount) {
    lines.push(`${discountLabel(data.discount)}: −${formatPrice(data.discount.amount)}`)
  }
  if (withTotal) {
    lines.push(`Total: ${formatPrice(data.total)}`)
    lines.push(...paymentRows(data).map(([label, value]) => `${label}: ${value}`))
  }
  return lines.join('\n')
}

function addressText(address: OrderShippingAddress | null) {
  return address ? `Shipping to:\n${addressLines(address).join('\n')}` : ''
}

function trackingRows(data: OrderEmailData): Array<[string, string]> {
  const t = data.tracking
  if (!t) return []
  const rows: Array<[string, string]> = []
  if (t.carrier) rows.push(['Carrier', escapeHtml(t.carrier)])
  if (t.number) rows.push(['Tracking number', t.url ? link(t.number, t.url) : escapeHtml(t.number)])
  return rows
}

function orderButton(data: OrderEmailData) {
  return data.orderUrl ? button('View your order', data.orderUrl) : ''
}

function joinText(parts: Array<string | null | false | undefined>) {
  return parts.filter(Boolean).join('\n\n')
}

function orderFooterHtml() {
  const base = siteUrl()
  return [
    `Check this order anytime on our ${footerLink('order tracking page', `${base}/track-order`)} with your email and order number, or ${footerLink('get a sign-in link', `${base}/login`)} to see all your orders.`,
    `Questions? Just reply to this email and we'll help. Motor Element · ${escapeHtml(base.replace(/^https?:\/\//, ''))}`,
  ].join('<br />')
}

function orderFooterText() {
  const base = siteUrl()
  return `Track your order: ${base}/track-order\nSee all your orders: ${base}/login`
}

function signOff() {
  return 'Motor Element'
}

function confirmation(data: OrderEmailData): RenderedEmail {
  const number = orderNumber(data)
  const hasDownloads = data.items.some((item) => item.downloads.length > 0)
  const intro = "Thanks for your order. We've received your payment and your custom piece is being prepared for print. We'll email you again with tracking as soon as it ships."
  const downloadNote = hasDownloads
    ? 'Your high-resolution artwork files are ready. Download them from the links below.'
    : null
  const html = renderLayout({
    footerHtml: orderFooterHtml(),
    preheader: `Order ${number} confirmed. We'll email tracking when it ships.`,
    eyebrow: `Order ${number}`,
    heading: 'Your order is confirmed',
    bodyHtml: [
      paragraph(greeting(data)),
      paragraph(intro),
      downloadNote ? paragraph(downloadNote) : '',
      expressNote(data) ? paragraph(expressNote(data)!) : '',
      orderButton(data),
      sectionHeading('Order summary'),
      itemsHtml(data, true, true),
      addressHtml(data.shippingAddress),
    ].join(''),
  })
  const text = joinText([
    greeting(data),
    intro,
    downloadNote,
    expressNote(data),
    `Order ${number}`,
    itemsText(data, true, true),
    addressText(data.shippingAddress),
    data.orderUrl && `View your order: ${data.orderUrl}`,
    `Questions? Just reply to this email.\n${signOff()}`,
  ])
  return { subject: `Order confirmed: ${number}`, html, text }
}

function designerReceived(data: OrderEmailData): RenderedEmail {
  const number = orderNumber(data)
  const priority = data.items.some((item) => item.designer && item.designerPriority)
  const turnaround = priority
    ? 'You chose priority, so our designer will have your illustration ready within 24 hours.'
    : 'Our designer usually completes illustrations within 1 to 3 days.'
  const intro = "Thanks for your order. We've received your payment and your car photo, and our designer is starting on your hand-made illustration."
  const next = "Once the artwork is finished we'll send your order to print, and you'll get another email with tracking when it ships."
  const html = renderLayout({
    footerHtml: orderFooterHtml(),
    preheader: `Order ${number} received. Your illustration is in the works.`,
    eyebrow: `Order ${number}`,
    heading: 'Your designer order is in',
    bodyHtml: [
      paragraph(greeting(data)),
      paragraph(intro),
      paragraph(turnaround),
      paragraph(next),
      expressNote(data) ? paragraph(expressNote(data)!) : '',
      orderButton(data),
      sectionHeading('Order summary'),
      itemsHtml(data, true, true),
      addressHtml(data.shippingAddress),
    ].join(''),
  })
  const text = joinText([
    greeting(data),
    intro,
    turnaround,
    next,
    expressNote(data),
    `Order ${number}`,
    itemsText(data, true, true),
    addressText(data.shippingAddress),
    data.orderUrl && `View your order: ${data.orderUrl}`,
    `Questions? Just reply to this email.\n${signOff()}`,
  ])
  return { subject: `We've received your designer order: ${number}`, html, text }
}

function shipped(data: OrderEmailData): RenderedEmail {
  const number = orderNumber(data)
  const intro = 'Good news: your order has left the print shop and is on its way to you.'
  const rows = trackingRows(data)
  const trackUrl = data.tracking?.url ?? null
  const html = renderLayout({
    footerHtml: orderFooterHtml(),
    preheader: `Order ${number} has shipped${data.tracking?.carrier ? ` with ${data.tracking.carrier}` : ''}.`,
    eyebrow: `Order ${number}`,
    heading: 'Your order has shipped',
    bodyHtml: [
      paragraph(greeting(data)),
      paragraph(intro),
      rows.length ? detailsTable(rows) : '',
      trackUrl ? `<div style="margin-top:16px;">${button('Track your parcel', trackUrl)}</div>` : '',
      mutedParagraph('Tracking can take up to 24 hours to show the first update.'),
      sectionHeading("What's in the box"),
      itemsHtml(data, false, false),
      addressHtml(data.shippingAddress),
    ].join(''),
  })
  const text = joinText([
    greeting(data),
    intro,
    [
      data.tracking?.carrier && `Carrier: ${data.tracking.carrier}`,
      data.tracking?.number && `Tracking number: ${data.tracking.number}`,
      trackUrl && `Track your parcel: ${trackUrl}`,
    ]
      .filter(Boolean)
      .join('\n'),
    'Tracking can take up to 24 hours to show the first update.',
    itemsText(data, false, false),
    addressText(data.shippingAddress),
    `Questions? Just reply to this email.\n${signOff()}`,
  ])
  return { subject: `Your order ${number} has shipped`, html, text }
}

function delivered(data: OrderEmailData): RenderedEmail {
  const number = orderNumber(data)
  const intro = 'Your order has been delivered. We hope it looks great and that you enjoy wearing it.'
  const issue = "If anything isn't right with your order, reply to this email within 30 days and we'll sort it out."
  const html = renderLayout({
    footerHtml: orderFooterHtml(),
    preheader: `Order ${number} has been delivered.`,
    eyebrow: `Order ${number}`,
    heading: 'Your order has arrived',
    bodyHtml: [
      paragraph(greeting(data)),
      paragraph(intro),
      paragraph(issue),
      sectionHeading('Delivered'),
      itemsHtml(data, false, false),
    ].join(''),
  })
  const text = joinText([greeting(data), intro, issue, itemsText(data, false, false), signOff()])
  return { subject: `Your order ${number} has been delivered`, html, text }
}

function refunded(data: OrderEmailData): RenderedEmail {
  const number = orderNumber(data)
  const total = data.refundAmount ?? data.total
  const amount = formatPrice(total)
  const toGiftCard = Math.min(data.giftCardRefunded ?? 0, total)
  const toCard = total - toGiftCard
  const destination =
    toGiftCard === 0
      ? 'to your original payment method'
      : toCard === 0
        ? 'back to your gift card'
        : `: ${formatPrice(toCard)} to your original payment method and ${formatPrice(toGiftCard)} back to your gift card`
  const intro = `We've refunded ${amount} for order ${number}${destination.startsWith(':') ? '' : ' '}${destination}.`
  const timing = [
    toGiftCard > 0 && 'The gift card balance is ready to use now.',
    toCard > 0 && 'Refunds usually appear within 5 to 10 business days, depending on your bank.',
  ]
    .filter(Boolean)
    .join(' ')
  const html = renderLayout({
    footerHtml: orderFooterHtml(),
    preheader: `${amount} refunded for order ${number}.`,
    eyebrow: `Order ${number}`,
    heading: 'Your refund is on its way',
    bodyHtml: [
      paragraph(greeting(data)),
      paragraph(intro),
      paragraph(timing),
      detailsTable([
        ['Order', escapeHtml(number)],
        ['Refunded', escapeHtml(amount)],
      ]),
    ].join(''),
  })
  const text = joinText([
    greeting(data),
    intro,
    timing,
    `Questions? Just reply to this email.\n${signOff()}`,
  ])
  return { subject: `Refund issued for order ${number}`, html, text }
}

function fulfillmentProblem(data: OrderEmailData): RenderedEmail {
  const number = orderNumber(data)
  const intro = "We've hit a problem producing your order, and our print partner can't complete it as it stands."
  const next = "We're looking into it now and will contact you shortly with your options, including a full refund if you'd prefer. You don't need to do anything yet."
  const html = renderLayout({
    footerHtml: orderFooterHtml(),
    preheader: `An update on order ${number}.`,
    eyebrow: `Order ${number}`,
    heading: 'An update on your order',
    bodyHtml: [
      paragraph(greeting(data)),
      paragraph(intro),
      paragraph(next),
      paragraph('Sorry for the delay. You can reply to this email at any time.'),
      sectionHeading('Order summary'),
      itemsHtml(data, false, true),
    ].join(''),
  })
  const text = joinText([
    greeting(data),
    intro,
    next,
    'Sorry for the delay. You can reply to this email at any time.',
    itemsText(data, false, true),
    signOff(),
  ])
  return { subject: `An update on your order ${number}`, html, text }
}

const RENDERERS: Record<OrderEmailType, (data: OrderEmailData) => RenderedEmail> = {
  order_confirmation: confirmation,
  designer_order_received: designerReceived,
  order_shipped: shipped,
  order_delivered: delivered,
  order_refunded: refunded,
  fulfillment_problem: fulfillmentProblem,
}

export const ORDER_EMAIL_TYPES = Object.keys(RENDERERS) as OrderEmailType[]

export function renderOrderEmail(type: OrderEmailType, data: OrderEmailData): RenderedEmail {
  const rendered = RENDERERS[type](data)
  return { ...rendered, text: `${rendered.text}\n\n${orderFooterText()}` }
}
