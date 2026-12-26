import { isAdminUser } from '@/lib/auth/roles'
import { findCreatorByEmail } from '@/lib/creators/creators'
import { CREATOR_DASHBOARD_PATH } from '@/lib/creators/terms'
import { button, emailFrom, emailReplyTo, mutedParagraph, paragraph, renderLayout, siteUrl } from '@/lib/email/layout'
import { getResend, reportEmailFailure } from '@/lib/email/resend'
import { captureServerError } from '@/lib/observability/server'
import { getCustomerOrdersByEmail } from '@/lib/supabase/queries/orders'
import { requireServiceClient } from '@/lib/supabase/storage'

const SIGN_IN_LINK_TYPES = ['magiclink', 'signup', 'email'] as const
type SignInLinkType = (typeof SIGN_IN_LINK_TYPES)[number]

type SignInLinkResult = 'sent' | 'no_orders' | 'blocked' | 'failed'

export function isSignInLinkType(value: unknown): value is SignInLinkType {
  return typeof value === 'string' && (SIGN_IN_LINK_TYPES as readonly string[]).includes(value)
}

export function safeReturnPath(value: unknown) {
  if (typeof value !== 'string') return '/account'
  if (/^\/account(\/[A-Za-z0-9/_-]*)?$/.test(value)) return value
  if (/^\/product\/[A-Za-z0-9_-]{1,120}$/.test(value)) return value
  return '/account'
}

const CUSTOMER_SIGN_IN = { sees: 'your orders', details: 'your orders, tracking and artwork downloads' }
const CREATOR_SIGN_IN = { sees: 'your creator dashboard', details: 'your clicks, orders, earnings and payouts' }

function renderSignInEmail(url: string, { sees, details } = CUSTOMER_SIGN_IN) {
  const heading = 'Your sign-in link'
  const html = renderLayout({
    preheader: `Sign in to Motor Element to see ${sees}. The link works once and expires in 1 hour.`,
    eyebrow: 'My account',
    heading,
    bodyHtml: [
      paragraph(`Use the button below to sign in and see ${details}.`),
      button('Sign in to my account', url),
      mutedParagraph('This link works once and expires in 1 hour.'),
      mutedParagraph("If you didn't ask for this, you can ignore this email. Nobody can sign in without the link."),
    ].join(''),
  })
  const text = [
    heading,
    '',
    `Sign in to see ${details}:`,
    url,
    '',
    'This link works once and expires in 1 hour.',
    "If you didn't ask for this, you can ignore this email.",
  ].join('\n')
  return { subject: 'Your Motor Element sign-in link', html, text }
}

function renderDesignSignInEmail(url: string) {
  const heading = 'Keep designing'
  const html = renderLayout({
    preheader: 'Sign in to Motor Element to unlock more designs today. The link works once and expires in 1 hour.',
    eyebrow: 'Design studio',
    heading,
    bodyHtml: [
      paragraph('Use the button below to sign in. Then go back to the tab with your design and generate again.'),
      button('Sign in and keep designing', url),
      mutedParagraph('This link works once and expires in 1 hour.'),
      mutedParagraph("If you didn't ask for this, you can ignore this email. Nobody can sign in without the link."),
    ].join(''),
  })
  const text = [
    heading,
    '',
    'Sign in to unlock more designs today, then go back to the tab with your design and generate again:',
    url,
    '',
    'This link works once and expires in 1 hour.',
    "If you didn't ask for this, you can ignore this email.",
  ].join('\n')
  return { subject: 'Your Motor Element sign-in link', html, text }
}

async function activeCreator(email: string) {
  return findCreatorByEmail(email).catch(async (error) => {
    console.error('[sign-in-link] creator check failed:', error instanceof Error ? error.message : error)
    await captureServerError(error, 'creators', { step: 'sign_in' })
    return null
  })
}

export async function sendCustomerSignInLink(email: string, next = '/account'): Promise<SignInLinkResult> {
  const creator = await activeCreator(email)
  if (creator && next === CREATOR_DASHBOARD_PATH) {
    return deliverSignInLink(email, next, (url) => renderSignInEmail(url, CREATOR_SIGN_IN))
  }
  const { data: orders, error: ordersError } = await getCustomerOrdersByEmail(email)
  if (ordersError) {
    console.error('[sign-in-link] order check failed:', ordersError)
    return 'failed'
  }
  if (!creator && (!orders || orders.length === 0)) {
    const { data: history, error: historyError } = await requireServiceClient()
      .rpc('read_shopify_history', {
        email_filter: email.trim().toLowerCase(),
        page_number: 1,
        reviews_only: false,
      })
    if (historyError) {
      console.error('[sign-in-link] historical order check failed:', historyError.code)
      return 'failed'
    }
    if (!history || history.total === 0) return 'no_orders'
  }

  return deliverSignInLink(email, next, (url) => renderSignInEmail(url))
}

export async function sendDesignSignInLink(email: string, next: string): Promise<SignInLinkResult> {
  return deliverSignInLink(email, next, renderDesignSignInEmail)
}

async function deliverSignInLink(
  email: string,
  next: string,
  render: (url: string) => { subject: string; html: string; text: string },
): Promise<SignInLinkResult> {
  const supabase = requireServiceClient()
  const { data, error } = await supabase.auth.admin.generateLink({ type: 'magiclink', email })
  if (error || !data?.properties?.hashed_token) {
    console.error('[sign-in-link] generateLink failed:', error?.message)
    return 'failed'
  }
  if (isAdminUser(data.user)) return 'blocked'

  const type = isSignInLinkType(data.properties.verification_type)
    ? data.properties.verification_type
    : 'magiclink'
  const params = new URLSearchParams({
    token_hash: data.properties.hashed_token,
    type,
    next: safeReturnPath(next),
  })
  const url = `${siteUrl()}/auth/confirm?${params.toString()}`
  const rendered = render(url)

  try {
    const { error: sendError } = await getResend().emails.send({
      from: emailFrom(),
      to: email,
      replyTo: emailReplyTo(),
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    })
    if (sendError) {
      console.error('[sign-in-link] send failed:', sendError.message)
      await reportEmailFailure('sign_in_link', sendError)
      return 'failed'
    }
  } catch (err) {
    console.error('[sign-in-link] send failed:', err instanceof Error ? err.message : err)
    await reportEmailFailure('sign_in_link', err)
    return 'failed'
  }
  return 'sent'
}
