import { getResend, reportEmailFailure } from './resend'
import { emailFrom, emailReplyTo, siteUrl } from './layout'
import { sanitizeBriefImageUrl } from './safeImageUrl'
import { sendAdminAlert } from './sendAdminAlert'
import {
  renderOrderEmail,
  type OrderEmailData,
  type OrderEmailType,
} from './templates/orderEmails'
import { requireServiceClient } from '@/lib/supabase/storage'
import { addOrderEvent, getOrderById } from '@/lib/supabase/queries/orders'
import { getStorefrontProductsByIds } from '@/lib/supabase/queries/products'
import { brandTeeLabel, BRAND_TEE_NAME } from '@/lib/shop/upsells'
import { orderItemDownloadLinks } from '@/lib/shop/downloadArtwork'
import type { Order } from '@/types/order'

const STALE_SENDING_MS = 10 * 60 * 1000

type SendOutcome = 'sent' | 'already_sent' | 'in_progress' | 'skipped' | 'failed'

type EmailClaim = { status: 'claimed'; id: string } | { status: 'already_sent' | 'in_progress' }

function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

async function claimOrderEmail(
  orderId: string,
  type: OrderEmailType,
  recipient: string
): Promise<EmailClaim> {
  const supabase = requireServiceClient()

  const { data: inserted, error: insertError } = await supabase
    .from('order_emails')
    .upsert(
      { order_id: orderId, type, recipient, status: 'sending' },
      { onConflict: 'order_id,type', ignoreDuplicates: true }
    )
    .select('id')
  if (insertError) throw new Error(`claimOrderEmail: ${insertError.message}`)
  if (inserted && inserted.length > 0) return { status: 'claimed', id: inserted[0].id }

  const { data: existing, error: selectError } = await supabase
    .from('order_emails')
    .select('id, status, attempts, updated_at')
    .eq('order_id', orderId)
    .eq('type', type)
    .single()
  if (selectError) throw new Error(`claimOrderEmail: ${selectError.message}`)
  if (existing.status === 'sent') return { status: 'already_sent' }

  const staleBefore = new Date(Date.now() - STALE_SENDING_MS).toISOString()
  const retryable =
    existing.status === 'failed' || (existing.status === 'sending' && existing.updated_at < staleBefore)
  if (!retryable) return { status: 'in_progress' }

  const { data: reclaimed, error: reclaimError } = await supabase
    .from('order_emails')
    .update({
      status: 'sending',
      recipient,
      error: null,
      attempts: existing.attempts + 1,
      updated_at: new Date().toISOString(),
    })
    .eq('id', existing.id)
    .eq('updated_at', existing.updated_at)
    .neq('status', 'sent')
    .select('id')
  if (reclaimError) throw new Error(`claimOrderEmail: ${reclaimError.message}`)
  return reclaimed && reclaimed.length > 0
    ? { status: 'claimed', id: existing.id }
    : { status: 'in_progress' }
}

async function finishOrderEmail(
  id: string,
  result: { resendId: string | null } | { error: string }
) {
  const supabase = requireServiceClient()
  const now = new Date().toISOString()
  const update =
    'error' in result
      ? { status: 'failed', error: result.error.slice(0, 2000), updated_at: now }
      : { status: 'sent', resend_id: result.resendId, sent_at: now, updated_at: now }
  const { error } = await supabase.from('order_emails').update(update).eq('id', id)
  if (error) console.error('[order-email] finishOrderEmail failed', id, error.message)
}

function orderConfirmationUrl(order: Pick<Order, 'stripeSessionId'>) {
  return order.stripeSessionId
    ? `${siteUrl()}/order-confirmation?session_id=${encodeURIComponent(order.stripeSessionId)}`
    : null
}

async function buildOrderEmailData(
  order: Order,
  extra: { refundAmount?: number | null }
): Promise<OrderEmailData> {
  const items = order.items ?? []
  const { data: products } = await getStorefrontProductsByIds(
    Array.from(new Set(items.map((item) => item.productId)))
  )
  const productNames = new Map((products ?? []).map((p) => [p.id, p.name]))

  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    customerName: order.shippingAddress?.name ?? null,
    total: order.total - order.amountDiscount,
    shipping:
      order.amountShipping > 0 || order.shippingMethod === 'express'
        ? { method: order.shippingMethod, amount: order.amountShipping }
        : null,
    discount:
      order.amountDiscount > 0
        ? { code: order.discountCode, amount: order.amountDiscount }
        : null,
    items: items.map((item) => ({
      name:
        item.customization?.lineKind === 'brand'
          ? `${BRAND_TEE_NAME} · ${brandTeeLabel(item.customization)}`
          : productNames.get(item.productId) ?? 'Custom item',
      size: item.size,
      color: item.color,
      quantity: item.quantity,
      lineTotal: item.lineTotal,
      thumbnailUrl:
        sanitizeBriefImageUrl(item.customization?.thumbnailUrl) ??
        sanitizeBriefImageUrl(item.frontArtworkUrl) ??
        sanitizeBriefImageUrl(item.backArtworkUrl) ??
        null,
      designer: item.illustrationMode === 'designer',
      designerPriority: item.designerPriority,
      downloads: orderItemDownloadLinks(item, order.stripeSessionId, siteUrl()),
    })),
    shippingAddress: order.shippingAddress,
    orderUrl: orderConfirmationUrl(order),
    tracking:
      order.trackingCarrier || order.trackingNumber
        ? { carrier: order.trackingCarrier, number: order.trackingNumber, url: order.trackingUrl }
        : null,
    giftCard: order.giftCardAmount,
    refundAmount: extra.refundAmount ?? null,
    giftCardRefunded: order.giftCardRefunded,
  }
}

export async function renderOrderEmailPreview(order: Order, type: OrderEmailType) {
  const refundAmount = type === 'order_refunded' ? order.amountRefunded : null
  return renderOrderEmail(type, await buildOrderEmailData(order, { refundAmount }))
}

export async function sendOrderEmail(
  orderId: string,
  type: OrderEmailType,
  extra: { refundAmount?: number | null } = {}
): Promise<SendOutcome> {
  let claimId: string | null = null
  try {
    const { data: order, error } = await getOrderById(orderId)
    if (error) throw new Error(`Order lookup failed: ${error}`)
    if (!order) {
      console.warn('[order-email] order not found', orderId, type)
      return 'skipped'
    }
    if (order.channel !== 'web') {
      await addOrderEvent({
        orderId,
        type: 'email_skipped',
        message: `${order.channel} order; ${type} not sent`,
        data: { emailType: type },
      })
      return 'skipped'
    }
    const recipient = order.customerEmail?.trim()
    if (!recipient) {
      console.warn('[order-email] order has no customer email', orderId, type)
      await addOrderEvent({
        orderId,
        type: 'email_skipped',
        message: `No customer email; ${type} not sent`,
        data: { emailType: type },
      })
      return 'skipped'
    }

    const claim = await claimOrderEmail(orderId, type, recipient)
    if (claim.status !== 'claimed') return claim.status
    claimId = claim.id

    const rendered = renderOrderEmail(type, await buildOrderEmailData(order, extra))
    const { data, error: sendError } = await getResend().emails.send(
      {
        from: emailFrom(),
        to: [recipient],
        replyTo: emailReplyTo(),
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        tags: [{ name: 'type', value: type }],
      },
      { idempotencyKey: `order-email/${orderId}/${type}` }
    )
    if (sendError) throw new Error(sendError.message || 'Resend error')

    await finishOrderEmail(claimId, { resendId: data?.id ?? null })
    await addOrderEvent({
      orderId,
      type: 'email_sent',
      message: `Customer email sent: ${type}`,
      data: { emailType: type, emailId: data?.id ?? null },
    })
    return 'sent'
  } catch (err) {
    const message = errorMessage(err)
    console.error('[order-email] send failed', orderId, type, message)
    await reportEmailFailure(`order_${type}`, err)
    if (claimId) await finishOrderEmail(claimId, { error: message })
    await addOrderEvent({
      orderId,
      type: 'email_failed',
      message: `Customer email failed: ${type}`,
      data: { emailType: type, error: message.slice(0, 1000) },
    }).catch(() => undefined)
    await sendAdminAlert({
      subject: `Customer email failed: ${type}`,
      orderId,
      lines: [
        ['Email', type],
        ['Error', message],
        ['Next step', 'Check Resend, then contact the customer manually if needed.'],
      ],
    })
    return 'failed'
  }
}
