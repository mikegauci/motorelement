import { requireServiceClient } from '@/lib/supabase/storage'
import { getOrderById } from '@/lib/supabase/queries/orders'
import { getProductsByIds } from '@/lib/supabase/queries/products'
import { sanitizeBriefImageUrl } from '@/lib/email/safeImageUrl'
import { siteUrl } from '@/lib/email/layout'
import { BRAND_TEE_NAME } from '@/lib/shop/upsells'
import { getStripe } from '@/lib/stripe/client'
import { createRecoveryCode, RECOVERY_PERCENT_OFF } from '@/lib/stripe/recoveryCode'
import {
  renderCheckoutRecoveryEmail,
  renderSavedDesignEmail,
  type MarketingCode,
} from '@/lib/email/templates/marketingEmails'
import { isMarketingSuppressed, normalizeEmail } from './suppression'
import { sendMarketingEmail } from './sendMarketingEmail'
import { hasUnsubscribeSecret, unsubscribePageUrl } from './unsubscribeToken'
import { captureServerError } from '@/lib/observability/server'

const HOUR_MS = 60 * 60 * 1000
const CHECKOUT_STEP_DELAYS_MS = { 1: HOUR_MS, 2: 24 * HOUR_MS } as const
const SAVED_DESIGN_REMINDER_DELAY_MS = 24 * HOUR_MS
const STALE_SENDING_MS = 15 * 60 * 1000
const MAX_ATTEMPTS = 3
const FREQUENCY_CAP_MS = 20 * HOUR_MS
const LATE_SEND_LIMIT_MS = 3 * 24 * HOUR_MS
const BATCH_SIZE = 25

type MarketingFlow = 'checkout_recovery' | 'saved_design'

interface MarketingRow {
  id: string
  flow: string
  step: number
  email: string
  order_id: string | null
  saved_design_id: string | null
  recovery_url: string | null
  status: string
  send_after: string
  attempts: number
  promotion_code_id: string | null
  promotion_code: string | null
  updated_at: string
}

const ROW_COLUMNS =
  'id, flow, step, email, order_id, saved_design_id, recovery_url, status, send_after, attempts, promotion_code_id, promotion_code, updated_at'

type ProcessOutcome = 'sent' | 'skipped' | 'cancelled' | 'failed' | 'busy'

function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`)
}

function savedDesignUrl(productSlug: string, token: string) {
  return `${siteUrl()}/product/${encodeURIComponent(productSlug)}?design=${encodeURIComponent(token)}`
}

export async function scheduleCheckoutRecovery(input: {
  orderId: string
  email: string
  recoveryUrl: string
}) {
  const email = normalizeEmail(input.email)
  const supabase = requireServiceClient()
  const now = Date.now()

  const { error: cancelError } = await supabase
    .from('marketing_emails')
    .update({ status: 'cancelled', skip_reason: 'superseded', updated_at: new Date().toISOString() })
    .eq('email', email)
    .eq('status', 'scheduled')
    .or(`flow.eq.saved_design,order_id.neq.${input.orderId}`)
  if (cancelError) console.error('[marketing] supersede failed', cancelError.message)

  const rows = ([1, 2] as const).map((step) => ({
    flow: 'checkout_recovery' as MarketingFlow,
    step,
    email,
    order_id: input.orderId,
    recovery_url: input.recoveryUrl,
    send_after: new Date(now + CHECKOUT_STEP_DELAYS_MS[step]).toISOString(),
  }))
  const { error } = await supabase
    .from('marketing_emails')
    .upsert(rows, { onConflict: 'order_id,step', ignoreDuplicates: true })
  if (error) throw new Error(`scheduleCheckoutRecovery: ${error.message}`)
}

export async function scheduleSavedDesignReminder(savedDesignId: string, email: string) {
  const supabase = requireServiceClient()
  const { error } = await supabase.from('marketing_emails').upsert(
    {
      flow: 'saved_design' as MarketingFlow,
      step: 2,
      email: normalizeEmail(email),
      saved_design_id: savedDesignId,
      send_after: new Date(Date.now() + SAVED_DESIGN_REMINDER_DELAY_MS).toISOString(),
    },
    { onConflict: 'saved_design_id,step', ignoreDuplicates: true }
  )
  if (error) throw new Error(`scheduleSavedDesignReminder: ${error.message}`)
}

export async function stopMarketingAfterPurchase(rawEmail: string, orderId: string) {
  const email = normalizeEmail(rawEmail)
  const supabase = requireServiceClient()
  const now = new Date().toISOString()
  const [cancelled, purchased] = await Promise.all([
    supabase
      .from('marketing_emails')
      .update({ status: 'cancelled', skip_reason: 'purchased', updated_at: now })
      .eq('email', email)
      .in('status', ['scheduled', 'failed']),
    supabase
      .from('saved_designs')
      .update({ purchased_at: now })
      .eq('email', email)
      .is('purchased_at', null),
  ])
  if (cancelled.error) console.error('[marketing] stop after purchase failed', orderId, cancelled.error.message)
  if (purchased.error) console.error('[marketing] mark designs purchased failed', orderId, purchased.error.message)
}

async function paidWebOrderSince(email: string, since: string) {
  const supabase = requireServiceClient()
  const { data, error } = await supabase
    .from('orders')
    .select('id')
    .ilike('customer_email', escapeLike(email))
    .neq('channel', 'etsy')
    .gte('paid_at', since)
    .limit(1)
  if (error) throw new Error(`paidWebOrderSince: ${error.message}`)
  return (data?.length ?? 0) > 0
}

async function recentlyMarketed(row: MarketingRow) {
  const supabase = requireServiceClient()
  const parentColumn = row.order_id ? 'order_id' : 'saved_design_id'
  const parentId = row.order_id ?? row.saved_design_id ?? ''
  const { data, error } = await supabase
    .from('marketing_emails')
    .select('id, flow, step')
    .eq('email', row.email)
    .eq('status', 'sent')
    .gte('sent_at', new Date(Date.now() - FREQUENCY_CAP_MS).toISOString())
    .or(`${parentColumn}.is.null,${parentColumn}.neq.${parentId}`)
    .limit(5)
  if (error) throw new Error(`recentlyMarketed: ${error.message}`)
  return (data ?? []).some((sent) => !(sent.flow === 'saved_design' && sent.step === 1))
}

async function finishRow(
  id: string,
  update: Partial<{
    status: string
    skip_reason: string | null
    error: string | null
    resend_id: string | null
    sent_at: string | null
    promotion_code_id: string | null
    promotion_code: string | null
  }>
) {
  const supabase = requireServiceClient()
  const { error } = await supabase
    .from('marketing_emails')
    .update({ ...update, updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) console.error('[marketing] finish row failed', id, error.message)
}

async function claimRow(row: MarketingRow): Promise<boolean> {
  const supabase = requireServiceClient()
  const { data, error } = await supabase
    .from('marketing_emails')
    .update({
      status: 'sending',
      attempts: row.attempts + 1,
      error: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', row.id)
    .eq('updated_at', row.updated_at)
    .in('status', ['scheduled', 'failed', 'sending'])
    .select('id')
  if (error) throw new Error(`claimRow: ${error.message}`)
  return (data?.length ?? 0) > 0
}

async function ensureCode(row: MarketingRow): Promise<MarketingCode | null> {
  if (row.step !== 2) return null
  if (row.promotion_code_id) {
    const existing = await getStripe().promotionCodes.retrieve(row.promotion_code_id)
    if (existing.active && existing.expires_at) {
      return {
        code: existing.code,
        percentOff: RECOVERY_PERCENT_OFF,
        expiresAt: new Date(existing.expires_at * 1000),
      }
    }
  }
  const code = await createRecoveryCode(row.id)
  await finishRow(row.id, { promotion_code_id: code.id, promotion_code: code.code })
  return { code: code.code, percentOff: code.percentOff, expiresAt: code.expiresAt }
}

async function checkoutRecoveryEmail(row: MarketingRow, code: MarketingCode | null) {
  if (!row.order_id || !row.recovery_url) return { stop: 'missing_order' as const }
  const { data: order, error } = await getOrderById(row.order_id)
  if (error) throw new Error(`order lookup: ${error}`)
  if (!order) return { stop: 'missing_order' as const }
  if (order.status !== 'expired') return { stop: `order_${order.status}` }
  if (await paidWebOrderSince(row.email, order.createdAt)) return { stop: 'purchased' as const }

  const items = order.items ?? []
  const { data: products } = await getProductsByIds(
    Array.from(new Set(items.map((item) => item.productId)))
  )
  const productNames = new Map((products ?? []).map((product) => [product.id, product.name]))
  return {
    email: renderCheckoutRecoveryEmail({
      step: row.step === 1 ? 1 : 2,
      items: items.map((item) => ({
        name:
          item.customization?.lineKind === 'brand'
            ? BRAND_TEE_NAME
            : productNames.get(item.productId) ?? 'Custom item',
        size: item.size,
        color: item.color,
        quantity: item.quantity,
        thumbnailUrl:
          sanitizeBriefImageUrl(item.customization?.thumbnailUrl) ??
          sanitizeBriefImageUrl(item.frontArtworkUrl) ??
          sanitizeBriefImageUrl(item.backArtworkUrl) ??
          null,
      })),
      recoveryUrl: row.recovery_url,
      code,
      unsubscribeUrl: unsubscribePageUrl(row.email),
    }),
  }
}

async function loadSavedDesign(id: string) {
  const supabase = requireServiceClient()
  const { data, error } = await supabase
    .from('saved_designs')
    .select('id, token, product_id, product_slug, mockup_url, expires_at, purchased_at, created_at')
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`saved design lookup: ${error.message}`)
  return data
}

async function productNameFor(productId: string | null) {
  if (!productId) return 'custom'
  const { data } = await getProductsByIds([productId])
  return data?.[0]?.name ?? 'custom'
}

export async function renderSavedDesignForRow(
  design: {
    token: string
    product_id: string | null
    product_slug: string
    mockup_url: string | null
    expires_at: string
  },
  step: 1 | 2,
  email: string,
  code: MarketingCode | null
) {
  return renderSavedDesignEmail({
    step,
    productName: await productNameFor(design.product_id),
    mockupUrl: sanitizeBriefImageUrl(design.mockup_url) ?? null,
    designUrl: savedDesignUrl(design.product_slug, design.token),
    linkExpiresAt: new Date(design.expires_at),
    code,
    unsubscribeUrl: unsubscribePageUrl(email),
  })
}

async function savedDesignReminderEmail(row: MarketingRow, code: MarketingCode | null) {
  if (!row.saved_design_id) return { stop: 'missing_design' as const }
  const design = await loadSavedDesign(row.saved_design_id)
  if (!design) return { stop: 'missing_design' as const }
  if (design.purchased_at) return { stop: 'purchased' as const }
  if (new Date(design.expires_at).getTime() < Date.now()) return { stop: 'link_expired' as const }
  if (await paidWebOrderSince(row.email, design.created_at)) return { stop: 'purchased' as const }
  return { email: await renderSavedDesignForRow(design, 2, row.email, code) }
}

async function stopReason(row: MarketingRow): Promise<string | null> {
  if (Date.now() - new Date(row.send_after).getTime() > LATE_SEND_LIMIT_MS) return 'too_late'
  const suppressed = await isMarketingSuppressed(row.email)
  if (suppressed) return `suppressed_${suppressed}`
  if (await recentlyMarketed(row)) return 'frequency_cap'
  return null
}

async function processRow(row: MarketingRow): Promise<ProcessOutcome> {
  if (!(await claimRow(row))) return 'busy'
  try {
    const early = await stopReason(row)
    if (early) {
      await finishRow(row.id, { status: early === 'too_late' ? 'skipped' : 'cancelled', skip_reason: early })
      return early === 'too_late' ? 'skipped' : 'cancelled'
    }

    const preview =
      row.flow === 'checkout_recovery'
        ? await checkoutRecoveryEmail(row, null)
        : await savedDesignReminderEmail(row, null)
    if ('stop' in preview && preview.stop) {
      await finishRow(row.id, { status: 'cancelled', skip_reason: preview.stop })
      return 'cancelled'
    }

    const code = await ensureCode(row)
    const built =
      row.flow === 'checkout_recovery'
        ? await checkoutRecoveryEmail(row, code)
        : await savedDesignReminderEmail(row, code)
    if (!('email' in built) || !built.email) {
      await finishRow(row.id, { status: 'cancelled', skip_reason: 'stopped' })
      return 'cancelled'
    }

    const { id, error } = await sendMarketingEmail({
      to: row.email,
      ...built.email,
      idempotencyKey: `marketing-email/${row.id}`,
    })
    if (error) {
      await finishRow(row.id, { status: 'failed', error: error.slice(0, 2000) })
      return 'failed'
    }
    await finishRow(row.id, { status: 'sent', resend_id: id, sent_at: new Date().toISOString() })
    return 'sent'
  } catch (err) {
    await captureServerError(err, 'marketing_cron', { flow: row.flow, rowId: row.id })
    await finishRow(row.id, { status: 'failed', error: errorMessage(err).slice(0, 2000) })
    return 'failed'
  }
}

export async function processDueMarketingEmails() {
  const counts: Record<ProcessOutcome, number> = { sent: 0, skipped: 0, cancelled: 0, failed: 0, busy: 0 }
  if (!hasUnsubscribeSecret()) {
    console.error('[marketing] MARKETING_UNSUBSCRIBE_SECRET is not set; marketing sends paused')
    await captureServerError(new Error('MARKETING_UNSUBSCRIBE_SECRET is not set; marketing sends paused'), 'marketing_cron')
    return { ...counts, paused: true }
  }
  const supabase = requireServiceClient()
  const nowIso = new Date().toISOString()
  const staleBefore = new Date(Date.now() - STALE_SENDING_MS).toISOString()
  const { data, error } = await supabase
    .from('marketing_emails')
    .select(ROW_COLUMNS)
    .lte('send_after', nowIso)
    .lt('attempts', MAX_ATTEMPTS)
    .or(`status.eq.scheduled,status.eq.failed,and(status.eq.sending,updated_at.lt.${staleBefore})`)
    .order('send_after', { ascending: true })
    .limit(BATCH_SIZE)
  if (error) throw new Error(`processDueMarketingEmails: ${error.message}`)

  for (const row of (data ?? []) as MarketingRow[]) {
    const outcome = await processRow(row)
    counts[outcome] += 1
  }
  return { ...counts, paused: false }
}
