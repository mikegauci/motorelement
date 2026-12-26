import { storefrontSlug } from '@/lib/shop/productSlugs'
import { requireServiceClient } from '@/lib/supabase/storage'
import { getOrderById } from '@/lib/supabase/queries/orders'
import { getStorefrontProductsByIds } from '@/lib/supabase/queries/products'
import { sanitizeBriefImageUrl } from '@/lib/email/safeImageUrl'
import { siteUrl } from '@/lib/email/layout'
import { brandTeeLabel, BRAND_TEE_NAME } from '@/lib/shop/upsells'
import { getStripe } from '@/lib/stripe/client'
import { createRecoveryCode, RECOVERY_PERCENT_OFF } from '@/lib/stripe/recoveryCode'
import { createFirstOrderCode } from '@/lib/stripe/firstOrderCode'
import { createWinBackCode, WIN_BACK_PERCENT_OFF } from '@/lib/stripe/winBackCode'
import { FIRST_ORDER_PERCENT_OFF } from '@/lib/conversion/offer'
import {
  renderCheckoutRecoveryEmail,
  renderFirstOrderReminderEmail,
  renderReviewRequestEmail,
  renderSavedDesignEmail,
  renderWinBackEmail,
  type MarketingCode,
} from '@/lib/email/templates/marketingEmails'
import { REVIEW_REWARD_PERCENT_OFF } from '@/lib/stripe/reviewRewardCode'
import { renderReferralInviteEmail } from '@/lib/email/templates/referralEmails'
import { hasPaidWebOrder } from '@/lib/conversion/signup'
import { referralUrlFor } from '@/lib/referrals/links'
import { hasReferralOffer } from '@/lib/referrals/offers'
import { referralsLive } from '@/lib/referrals/settings'
import { firstNameFrom, loadReviewableOrder, reviewProductLabel } from '@/lib/reviews/orderReview'
import { shareableItemIds } from '@/lib/sharedDesigns/orderDesigns'
import { sharingLive } from '@/lib/sharedDesigns/settings'
import { retryPendingReviewRewards } from '@/lib/reviews/reviewReward'
import { reviewPageUrl, sharePageUrl } from './orderLinks'
import { isMarketingSuppressed, normalizeEmail } from './suppression'
import { sendMarketingEmail } from './sendMarketingEmail'
import { hasUnsubscribeSecret, unsubscribePageUrl } from './unsubscribeToken'
import { captureServerError } from '@/lib/observability/server'
import type { Order } from '@/types/order'

const HOUR_MS = 60 * 60 * 1000
const CHECKOUT_STEP_DELAYS_MS = { 1: HOUR_MS, 2: 24 * HOUR_MS } as const
const SAVED_DESIGN_REMINDER_DELAY_MS = 24 * HOUR_MS
const STALE_SENDING_MS = 15 * 60 * 1000
const MAX_ATTEMPTS = 3
const FREQUENCY_CAP_MS = 20 * HOUR_MS
const LATE_SEND_LIMIT_MS = 3 * 24 * HOUR_MS
const BATCH_SIZE = 25
const DAY_MS = 24 * HOUR_MS
const REVIEW_REQUEST_STEP = 3
const REVIEW_AFTER_DELIVERY_MS = 3 * DAY_MS
const REVIEW_AFTER_SHIPPING_MS = 10 * DAY_MS
const FIRST_ORDER_REMINDER_AFTER_SIGNUP_MS = 3 * DAY_MS
const FIRST_ORDER_REMINDER_BEFORE_EXPIRY_MS = 3 * DAY_MS
const ENQUEUE_LOOKBACK_MS = 40 * DAY_MS
const ENQUEUE_LIMIT = 200
const WIN_BACK_STEP = 4
const WIN_BACK_AFTER_PAID_MS = 75 * DAY_MS
const REFERRAL_INVITE_STEP = 5
const REFERRAL_INVITE_AFTER_DELIVERY_MS = 7 * DAY_MS
const WIN_BACK_ORDER_STATUSES = ['paid', 'awaiting_artwork', 'in_production', 'shipped', 'delivered']

type MarketingFlow =
  | 'checkout_recovery'
  | 'saved_design'
  | 'review_request'
  | 'first_order_reminder'
  | 'win_back'
  | 'referral_invite'
const PURCHASE_STOPS_FLOWS: MarketingFlow[] = ['checkout_recovery', 'saved_design', 'first_order_reminder', 'win_back']

interface MarketingRow {
  id: string
  flow: string
  step: number
  email: string
  order_id: string | null
  saved_design_id: string | null
  first_order_signup_id: string | null
  recovery_url: string | null
  status: string
  send_after: string
  attempts: number
  promotion_code_id: string | null
  promotion_code: string | null
  updated_at: string
}

const ROW_COLUMNS =
  'id, flow, step, email, order_id, saved_design_id, first_order_signup_id, recovery_url, status, send_after, attempts, promotion_code_id, promotion_code, updated_at'

type ProcessOutcome = 'sent' | 'skipped' | 'cancelled' | 'failed' | 'busy'

function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`)
}

function savedDesignUrl(productSlug: string, token: string, code: string | null = null) {
  const url = `${siteUrl()}/product/${encodeURIComponent(storefrontSlug(productSlug))}?design=${encodeURIComponent(token)}`
  return code ? `${url}&code=${encodeURIComponent(code)}` : url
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
    .in('flow', ['checkout_recovery', 'saved_design'])
    .or(`flow.eq.saved_design,order_id.neq.${input.orderId}`)
  if (cancelError) console.error('[marketing] supersede failed', cancelError.message)

  const { data: order, error: orderError } = await getOrderById(input.orderId)
  if (orderError) throw new Error(`scheduleCheckoutRecovery: ${orderError}`)
  const agreed = order?.marketingOptIn === true || (await hasMarketingConsent(email))
  const steps: (1 | 2)[] = agreed ? [1, 2] : [1]
  const rows = steps.map((step) => ({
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
      .in('flow', PURCHASE_STOPS_FLOWS)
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

async function emailsWithMarketingConsent(emails: string[]) {
  const { data, error } = await requireServiceClient()
    .from('customers')
    .select('email')
    .in('email', emails)
    .eq('marketing_consent', true)
  if (error) throw new Error(`emailsWithMarketingConsent: ${error.message}`)
  return new Set((data ?? []).map((customer) => customer.email))
}

async function hasMarketingConsent(email: string) {
  return (await emailsWithMarketingConsent([email])).has(email)
}

async function recentlyMarketed(row: MarketingRow) {
  const supabase = requireServiceClient()
  const parentColumn = row.order_id
    ? 'order_id'
    : row.saved_design_id
      ? 'saved_design_id'
      : 'first_order_signup_id'
  const parentId = row.order_id ?? row.saved_design_id ?? row.first_order_signup_id ?? ''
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

function codeKind(row: MarketingRow) {
  if (row.flow === 'checkout_recovery' && row.step === 2) return 'recovery' as const
  if (row.flow === 'saved_design' && row.step === 2) return 'first_order' as const
  if (row.flow === 'win_back') return 'win_back' as const
  return null
}

const CODE_PERCENT_OFF = {
  recovery: RECOVERY_PERCENT_OFF,
  first_order: FIRST_ORDER_PERCENT_OFF,
  win_back: WIN_BACK_PERCENT_OFF,
} as const

async function createCode(kind: NonNullable<ReturnType<typeof codeKind>>, rowId: string) {
  if (kind === 'first_order') {
    const code = await createFirstOrderCode({ marketingEmailId: rowId })
    return { ...code, percentOff: FIRST_ORDER_PERCENT_OFF }
  }
  return kind === 'win_back' ? createWinBackCode(rowId) : createRecoveryCode(rowId)
}

async function ensureCode(row: MarketingRow): Promise<MarketingCode | null> {
  const kind = codeKind(row)
  if (!kind) return null
  if (row.promotion_code_id) {
    const existing = await getStripe().promotionCodes.retrieve(row.promotion_code_id)
    if (existing.active && existing.expires_at) {
      return {
        code: existing.code,
        percentOff: CODE_PERCENT_OFF[kind],
        expiresAt: new Date(existing.expires_at * 1000),
      }
    }
  }
  const code = await createCode(kind, row.id)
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
  if (row.step === 2 && !order.marketingOptIn && !(await hasMarketingConsent(row.email))) {
    return { stop: 'no_marketing_consent' as const }
  }

  const items = order.items ?? []
  const { data: products } = await getStorefrontProductsByIds(
    Array.from(new Set(items.map((item) => item.productId)))
  )
  const productNames = new Map((products ?? []).map((product) => [product.id, product.name]))
  return {
    email: renderCheckoutRecoveryEmail({
      step: row.step === 1 ? 1 : 2,
      items: items.map((item) => ({
        name:
          item.customization?.lineKind === 'brand'
            ? `${BRAND_TEE_NAME} · ${brandTeeLabel(item.customization)}`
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
  const { data } = await getStorefrontProductsByIds([productId])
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
    designUrl: savedDesignUrl(design.product_slug, design.token, code?.code ?? null),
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
  if (await hasPaidWebOrder(row.email)) return { stop: 'purchased' as const }
  if (await alreadyGotFirstOrderCode(row)) return { stop: 'has_code' as const }
  return { email: await renderSavedDesignForRow(design, 2, row.email, code) }
}

async function alreadyGotFirstOrderCode(row: MarketingRow) {
  const supabase = requireServiceClient()
  const [signup, designCode] = await Promise.all([
    supabase
      .from('first_order_signups')
      .select('id')
      .eq('email', row.email)
      .eq('status', 'sent')
      .limit(1),
    supabase
      .from('marketing_emails')
      .select('id')
      .eq('email', row.email)
      .eq('flow', 'saved_design')
      .eq('status', 'sent')
      .not('promotion_code', 'is', null)
      .neq('id', row.id)
      .limit(1),
  ])
  if (signup.error) throw new Error(`first order signup lookup: ${signup.error.message}`)
  if (designCode.error) throw new Error(`saved design code lookup: ${designCode.error.message}`)
  if ((signup.data?.length ?? 0) > 0 || (designCode.data?.length ?? 0) > 0) return true
  return hasReferralOffer(row.email)
}

async function shareUrlFor(order: Order) {
  if (!(await sharingLive())) return null
  return (await shareableItemIds([order])).size > 0 ? sharePageUrl(order.id) : null
}

async function reviewRequestEmail(row: MarketingRow) {
  if (!row.order_id) return { stop: 'missing_order' as const }
  const loaded = await loadReviewableOrder(row.order_id)
  if (!loaded) return { stop: 'missing_order' as const }
  if (!loaded.eligible) {
    return { stop: loaded.order.amountRefunded > 0 ? 'refunded' : `order_${loaded.order.status}` }
  }
  if (loaded.reviewed) return { stop: 'already_reviewed' as const }
  return {
    email: renderReviewRequestEmail({
      firstName: loaded.firstName || null,
      productName: reviewProductLabel(loaded.productNames),
      thumbnailUrl: loaded.thumbnailUrl,
      reviewUrl: reviewPageUrl(loaded.order.id),
      shareUrl: await shareUrlFor(loaded.order),
      rewardPercentOff: REVIEW_REWARD_PERCENT_OFF,
      unsubscribeUrl: unsubscribePageUrl(row.email),
    }),
  }
}

async function winBackEmail(row: MarketingRow, code: MarketingCode | null) {
  if (!row.order_id) return { stop: 'missing_order' as const }
  const loaded = await loadReviewableOrder(row.order_id)
  if (!loaded) return { stop: 'missing_order' as const }
  const { order } = loaded
  if (order.channel !== 'web' || !order.paidAt) return { stop: 'not_web_order' as const }
  if (!WIN_BACK_ORDER_STATUSES.includes(order.status)) return { stop: `order_${order.status}` }
  if (order.amountRefunded > 0 && order.amountRefunded >= order.total - order.amountDiscount) {
    return { stop: 'refunded' as const }
  }
  const after = new Date(new Date(order.paidAt).getTime() + 1).toISOString()
  if (await paidWebOrderSince(row.email, after)) return { stop: 'ordered_again' as const }
  if (!(await hasMarketingConsent(row.email))) return { stop: 'no_marketing_consent' as const }
  if (!code) return { email: null }
  return {
    email: renderWinBackEmail({
      firstName: loaded.firstName || null,
      productName: reviewProductLabel(loaded.productNames),
      thumbnailUrl: loaded.thumbnailUrl,
      code,
      unsubscribeUrl: unsubscribePageUrl(row.email),
    }),
  }
}

async function referralInviteEmail(row: MarketingRow) {
  if (!row.order_id) return { stop: 'missing_order' as const }
  if (!(await referralsLive())) return { stop: 'referrals_off' as const }
  const { data: order, error } = await getOrderById(row.order_id)
  if (error) throw new Error(`order lookup: ${error}`)
  if (!order) return { stop: 'missing_order' as const }
  if (order.status !== 'delivered') return { stop: `order_${order.status}` }
  if (order.amountRefunded > 0) return { stop: 'refunded' as const }
  if (!(await hasMarketingConsent(row.email))) return { stop: 'no_marketing_consent' as const }
  const url = await referralUrlFor(row.email)
  if (!url) return { stop: 'no_referral_link' as const }
  return {
    email: renderReferralInviteEmail({
      firstName: firstNameFrom(order.shippingAddress?.name) || null,
      url,
      unsubscribeUrl: unsubscribePageUrl(row.email),
    }),
  }
}

async function promotionCodeRedeemable(promotionCodeId: string) {
  const promotion = await getStripe().promotionCodes.retrieve(promotionCodeId)
  if (!promotion.active) return false
  if (promotion.expires_at && promotion.expires_at * 1000 <= Date.now()) return false
  return promotion.max_redemptions === null || promotion.times_redeemed < promotion.max_redemptions
}

async function firstOrderReminderEmail(row: MarketingRow) {
  if (!row.first_order_signup_id) return { stop: 'missing_signup' as const }
  const { data: signup, error } = await requireServiceClient()
    .from('first_order_signups')
    .select('status, promotion_code_id, promotion_code, expires_at')
    .eq('id', row.first_order_signup_id)
    .maybeSingle()
  if (error) throw new Error(`signup lookup: ${error.message}`)
  if (!signup) return { stop: 'missing_signup' as const }
  if (signup.status !== 'sent' || !signup.promotion_code_id || !signup.promotion_code || !signup.expires_at) {
    return { stop: 'no_code' as const }
  }
  const expiresAt = new Date(signup.expires_at)
  if (expiresAt.getTime() <= Date.now()) return { stop: 'code_expired' as const }
  if (await hasPaidWebOrder(row.email)) return { stop: 'purchased' as const }
  if (await hasReferralOffer(row.email)) return { stop: 'has_referral_code' as const }
  if (!(await promotionCodeRedeemable(signup.promotion_code_id))) return { stop: 'code_used' as const }
  return {
    email: renderFirstOrderReminderEmail({
      step: row.step === 1 ? 1 : 2,
      code: signup.promotion_code,
      expiresAt,
      unsubscribeUrl: unsubscribePageUrl(row.email),
    }),
  }
}

async function buildEmail(row: MarketingRow, code: MarketingCode | null) {
  switch (row.flow) {
    case 'checkout_recovery':
      return checkoutRecoveryEmail(row, code)
    case 'saved_design':
      return savedDesignReminderEmail(row, code)
    case 'review_request':
      return reviewRequestEmail(row)
    case 'first_order_reminder':
      return firstOrderReminderEmail(row)
    case 'win_back':
      return winBackEmail(row, code)
    case 'referral_invite':
      return referralInviteEmail(row)
    default:
      return { stop: 'unknown_flow' as const }
  }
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

    const preview = await buildEmail(row, null)
    if ('stop' in preview && preview.stop) {
      await finishRow(row.id, { status: 'cancelled', skip_reason: preview.stop })
      return 'cancelled'
    }

    const code = await ensureCode(row)
    const built = code ? await buildEmail(row, code) : preview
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

async function enqueueReviewRequests() {
  const now = Date.now()
  const since = new Date(now - ENQUEUE_LOOKBACK_MS).toISOString()
  const deliveredBefore = new Date(now - REVIEW_AFTER_DELIVERY_MS).toISOString()
  const shippedBefore = new Date(now - REVIEW_AFTER_SHIPPING_MS).toISOString()
  const supabase = requireServiceClient()
  const { data, error } = await supabase
    .from('orders')
    .select('id, customer_email, delivered_at, shipped_at')
    .in('status', ['shipped', 'delivered'])
    .neq('channel', 'etsy')
    .eq('amount_refunded', 0)
    .not('customer_email', 'is', null)
    .or(
      `and(delivered_at.gte.${since},delivered_at.lte.${deliveredBefore}),and(delivered_at.is.null,shipped_at.gte.${since},shipped_at.lte.${shippedBefore})`
    )
    .limit(ENQUEUE_LIMIT)
  if (error) throw new Error(`enqueueReviewRequests: ${error.message}`)
  const rows = (data ?? []).flatMap((order) => {
    if (!order.customer_email) return []
    const sendAfter = order.delivered_at
      ? new Date(order.delivered_at).getTime() + REVIEW_AFTER_DELIVERY_MS
      : new Date(order.shipped_at ?? now).getTime() + REVIEW_AFTER_SHIPPING_MS
    return [
      {
        flow: 'review_request' as MarketingFlow,
        step: REVIEW_REQUEST_STEP,
        email: normalizeEmail(order.customer_email),
        order_id: order.id,
        send_after: new Date(sendAfter).toISOString(),
      },
    ]
  })
  if (rows.length === 0) return 0
  const { data: inserted, error: insertError } = await supabase
    .from('marketing_emails')
    .upsert(rows, { onConflict: 'order_id,step', ignoreDuplicates: true })
    .select('id')
  if (insertError) throw new Error(`enqueueReviewRequests: ${insertError.message}`)
  return inserted?.length ?? 0
}

async function enqueueFirstOrderReminders() {
  const now = Date.now()
  const supabase = requireServiceClient()
  const { data, error } = await supabase
    .from('first_order_signups')
    .select('id, email, created_at, expires_at')
    .eq('status', 'sent')
    .not('promotion_code', 'is', null)
    .gt('expires_at', new Date(now).toISOString())
    .gte('created_at', new Date(now - ENQUEUE_LOOKBACK_MS).toISOString())
    .limit(ENQUEUE_LIMIT)
  if (error) throw new Error(`enqueueFirstOrderReminders: ${error.message}`)
  const rows = (data ?? []).flatMap((signup) => {
    if (!signup.expires_at) return []
    const email = normalizeEmail(signup.email)
    const afterSignup = new Date(signup.created_at).getTime() + FIRST_ORDER_REMINDER_AFTER_SIGNUP_MS
    const beforeExpiry = new Date(signup.expires_at).getTime() - FIRST_ORDER_REMINDER_BEFORE_EXPIRY_MS
    return ([
      [1, afterSignup],
      [2, beforeExpiry],
    ] as const)
      .filter(([step, at]) => step === 1 || at > afterSignup)
      .map(([step, at]) => ({
        flow: 'first_order_reminder' as MarketingFlow,
        step,
        email,
        first_order_signup_id: signup.id,
        send_after: new Date(at).toISOString(),
      }))
  })
  if (rows.length === 0) return 0
  const { data: inserted, error: insertError } = await supabase
    .from('marketing_emails')
    .upsert(rows, { onConflict: 'first_order_signup_id,step', ignoreDuplicates: true })
    .select('id')
  if (insertError) throw new Error(`enqueueFirstOrderReminders: ${insertError.message}`)
  return inserted?.length ?? 0
}

async function enqueueWinBacks() {
  const now = Date.now()
  const paidBefore = new Date(now - WIN_BACK_AFTER_PAID_MS).toISOString()
  const paidSince = new Date(now - WIN_BACK_AFTER_PAID_MS - LATE_SEND_LIMIT_MS).toISOString()
  const supabase = requireServiceClient()
  const { data, error } = await supabase
    .from('orders')
    .select('id, customer_email, paid_at')
    .eq('channel', 'web')
    .in('status', WIN_BACK_ORDER_STATUSES)
    .not('customer_email', 'is', null)
    .gte('paid_at', paidSince)
    .lte('paid_at', paidBefore)
    .order('paid_at', { ascending: false })
    .limit(ENQUEUE_LIMIT)
  if (error) throw new Error(`enqueueWinBacks: ${error.message}`)
  const latestByEmail = new Map<string, { id: string; paid_at: string }>()
  for (const order of data ?? []) {
    if (!order.customer_email || !order.paid_at) continue
    const email = normalizeEmail(order.customer_email)
    if (!latestByEmail.has(email)) latestByEmail.set(email, { id: order.id, paid_at: order.paid_at })
  }
  if (latestByEmail.size === 0) return 0
  const consented = await emailsWithMarketingConsent(Array.from(latestByEmail.keys()))
  const agreed = Array.from(latestByEmail).filter(([email]) => consented.has(email))
  const rows = agreed.map(([email, order]) => ({
    flow: 'win_back' as MarketingFlow,
    step: WIN_BACK_STEP,
    email,
    order_id: order.id,
    send_after: new Date(new Date(order.paid_at).getTime() + WIN_BACK_AFTER_PAID_MS).toISOString(),
  }))
  if (rows.length === 0) return 0
  const { data: inserted, error: insertError } = await supabase
    .from('marketing_emails')
    .upsert(rows, { onConflict: 'order_id,step', ignoreDuplicates: true })
    .select('id')
  if (insertError) throw new Error(`enqueueWinBacks: ${insertError.message}`)
  return inserted?.length ?? 0
}

async function enqueueReferralInvites() {
  if (!(await referralsLive())) return 0
  const deliveredBefore = Date.now() - REFERRAL_INVITE_AFTER_DELIVERY_MS
  const supabase = requireServiceClient()
  const { data, error } = await supabase
    .from('orders')
    .select('id, customer_email, delivered_at')
    .eq('channel', 'web')
    .eq('status', 'delivered')
    .eq('amount_refunded', 0)
    .not('customer_email', 'is', null)
    .gte('delivered_at', new Date(deliveredBefore - LATE_SEND_LIMIT_MS).toISOString())
    .lte('delivered_at', new Date(deliveredBefore).toISOString())
    .order('delivered_at', { ascending: true })
    .limit(ENQUEUE_LIMIT)
  if (error) throw new Error(`enqueueReferralInvites: ${error.message}`)
  const firstByEmail = new Map<string, { id: string; delivered_at: string }>()
  for (const order of data ?? []) {
    if (!order.customer_email || !order.delivered_at) continue
    const email = normalizeEmail(order.customer_email)
    if (!firstByEmail.has(email)) firstByEmail.set(email, { id: order.id, delivered_at: order.delivered_at })
  }
  if (firstByEmail.size === 0) return 0
  const consented = await emailsWithMarketingConsent(Array.from(firstByEmail.keys()))
  for (const email of Array.from(firstByEmail.keys())) if (!consented.has(email)) firstByEmail.delete(email)
  if (firstByEmail.size === 0) return 0
  const { data: invited, error: invitedError } = await supabase
    .from('marketing_emails')
    .select('email')
    .eq('flow', 'referral_invite')
    .in('email', Array.from(firstByEmail.keys()))
    .in('status', ['scheduled', 'sending', 'sent', 'failed'])
  if (invitedError) throw new Error(`enqueueReferralInvites: ${invitedError.message}`)
  for (const { email } of invited ?? []) firstByEmail.delete(email)
  if (firstByEmail.size === 0) return 0
  const rows = Array.from(firstByEmail, ([email, order]) => ({
    flow: 'referral_invite' as MarketingFlow,
    step: REFERRAL_INVITE_STEP,
    email,
    order_id: order.id,
    send_after: new Date(new Date(order.delivered_at).getTime() + REFERRAL_INVITE_AFTER_DELIVERY_MS).toISOString(),
  }))
  const { data: inserted, error: insertError } = await supabase
    .from('marketing_emails')
    .upsert(rows, { onConflict: 'order_id,step', ignoreDuplicates: true })
    .select('id')
  if (insertError) throw new Error(`enqueueReferralInvites: ${insertError.message}`)
  return inserted?.length ?? 0
}

async function runSafely(label: string, task: () => Promise<number>) {
  try {
    return await task()
  } catch (err) {
    console.error(`[marketing] ${label} failed`, errorMessage(err))
    await captureServerError(err, 'marketing_cron', { step: label })
    return 0
  }
}

export async function processDueMarketingEmails() {
  const counts: Record<ProcessOutcome, number> = { sent: 0, skipped: 0, cancelled: 0, failed: 0, busy: 0 }
  if (!hasUnsubscribeSecret()) {
    console.error('[marketing] MARKETING_UNSUBSCRIBE_SECRET is not set; marketing sends paused')
    await captureServerError(new Error('MARKETING_UNSUBSCRIBE_SECRET is not set; marketing sends paused'), 'marketing_cron')
    return { ...counts, paused: true }
  }
  const queued = {
    reviewRequests: await runSafely('enqueue_review_requests', enqueueReviewRequests),
    firstOrderReminders: await runSafely('enqueue_first_order_reminders', enqueueFirstOrderReminders),
    winBacks: await runSafely('enqueue_win_backs', enqueueWinBacks),
    referralInvites: await runSafely('enqueue_referral_invites', enqueueReferralInvites),
    reviewRewardsRetried: await runSafely('retry_review_rewards', retryPendingReviewRewards),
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
  return { ...counts, ...queued, paused: false }
}
