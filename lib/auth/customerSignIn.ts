import { isAdminUser } from '@/lib/auth/roles'
import { button, emailFrom, emailReplyTo, mutedParagraph, paragraph, renderLayout, siteUrl } from '@/lib/email/layout'
import { getResend, reportEmailFailure } from '@/lib/email/resend'
import { getCustomerOrdersByEmail } from '@/lib/supabase/queries/orders'
import { requireServiceClient } from '@/lib/supabase/storage'

const SIGN_IN_LINK_TYPES = ['magiclink', 'signup', 'email'] as const
type SignInLinkType = (typeof SIGN_IN_LINK_TYPES)[number]

type SignInLinkResult = 'sent' | 'no_orders' | 'blocked' | 'failed'

export function isSignInLinkType(value: unknown): value is SignInLinkType {
  return typeof value === 'string' && (SIGN_IN_LINK_TYPES as readonly string[]).includes(value)
}

export function safeAccountPath(value: unknown) {
  if (typeof value !== 'string') return '/account'
  if (!/^\/account(\/[A-Za-z0-9/_-]*)?$/.test(value)) return '/account'
  return value
}

function renderSignInEmail(url: string) {
  const heading = 'Your sign-in link'
  const html = renderLayout({
    preheader: 'Sign in to Motor Element to see your orders. The link works once and expires in 1 hour.',
    eyebrow: 'My account',
    heading,
    bodyHtml: [
      paragraph('Use the button below to sign in and see your orders, tracking and artwork downloads.'),
      button('Sign in to my account', url),
      mutedParagraph('This link works once and expires in 1 hour.'),
      mutedParagraph("If you didn't ask for this, you can ignore this email. Nobody can sign in without the link."),
    ].join(''),
  })
  const text = [
    heading,
    '',
    'Sign in to see your orders, tracking and artwork downloads:',
    url,
    '',
    'This link works once and expires in 1 hour.',
    "If you didn't ask for this, you can ignore this email.",
  ].join('\n')
  return { subject: 'Your Motor Element sign-in link', html, text }
}

export async function sendCustomerSignInLink(email: string, next = '/account'): Promise<SignInLinkResult> {
  const { data: orders, error: ordersError } = await getCustomerOrdersByEmail(email)
  if (ordersError) {
    console.error('[sign-in-link] order check failed:', ordersError)
    return 'failed'
  }
  if (!orders || orders.length === 0) return 'no_orders'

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
    next: safeAccountPath(next),
  })
  const url = `${siteUrl()}/auth/confirm?${params.toString()}`
  const rendered = renderSignInEmail(url)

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
