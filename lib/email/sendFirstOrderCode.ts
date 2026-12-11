import { getResend, reportEmailFailure } from './resend'
import {
  button,
  emailFrom,
  emailReplyTo,
  escapeHtml,
  mutedParagraph,
  paragraph,
  renderLayout,
  siteUrl,
} from './layout'
import { FIRST_ORDER_PERCENT_OFF } from '@/lib/conversion/offer'
import { marketingFooterHtml, marketingFooterText } from './templates/marketingEmails'
import {
  hasUnsubscribeSecret,
  listUnsubscribeHeaders,
  unsubscribePageUrl,
} from '@/lib/marketing/unsubscribeToken'
import { SUPPORT_EMAIL } from '@/lib/shop/siteInfo'

const DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

function codeBlock(code: string) {
  return `<p style="margin:0 0 20px;"><span style="display:inline-block;padding:14px 22px;border:2px dashed #DC2626;border-radius:6px;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:22px;font-weight:700;letter-spacing:0.12em;color:#0A0A0A;">${escapeHtml(code)}</span></p>`
}

const SIGNUP_REASON = "You're getting this because you asked for a first-order code on motorelement.com."

function renderFirstOrderEmail({ to, code, expiresAt }: { to: string; code: string; expiresAt: Date }) {
  const unsubscribeUrl = hasUnsubscribeSecret() ? unsubscribePageUrl(to) : null
  const expires = DATE_FORMAT.format(expiresAt)
  const heading = `Here's ${FIRST_ORDER_PERCENT_OFF}% off your first order`
  const bodyHtml = [
    paragraph(
      'Thanks for joining Motor Element. Turn a photo of your car into custom artwork and put it on a tee, hoodie or mug.'
    ),
    paragraph('Enter this code at checkout:'),
    codeBlock(code),
    button('Design yours', `${siteUrl()}/products`),
    mutedParagraph(
      `Valid for one first order until ${expires}. Single use, can't be combined with other codes.`
    ),
    mutedParagraph(
      unsubscribeUrl
        ? "We'll occasionally email you about new designs and drops. You can unsubscribe at any time with the link below."
        : `${SIGNUP_REASON} We'll occasionally email you about new designs and drops; reply to unsubscribe at any time.`
    ),
  ].join('')

  return {
    subject: `Your ${FIRST_ORDER_PERCENT_OFF}% off code: ${code}`,
    html: renderLayout({
      preheader: `Use ${code} for ${FIRST_ORDER_PERCENT_OFF}% off your first order. Valid until ${expires}.`,
      eyebrow: 'Welcome',
      heading,
      bodyHtml,
      ...(unsubscribeUrl && { footerHtml: marketingFooterHtml(unsubscribeUrl, SIGNUP_REASON) }),
    }),
    text: [
      heading,
      '',
      `Your code: ${code}`,
      `Valid for one first order until ${expires}.`,
      '',
      `Design yours: ${siteUrl()}/products`,
      unsubscribeUrl ? marketingFooterText(unsubscribeUrl, SIGNUP_REASON) : '',
    ].join('\n'),
  }
}

export async function sendFirstOrderCode(input: {
  to: string
  code: string
  expiresAt: Date
}): Promise<{ id: string | null; error: string | null }> {
  const email = renderFirstOrderEmail(input)
  try {
    const { data, error } = await getResend().emails.send({
      from: emailFrom(),
      to: input.to,
      replyTo: emailReplyTo(),
      subject: email.subject,
      html: email.html,
      text: email.text,
      ...(hasUnsubscribeSecret() && { headers: listUnsubscribeHeaders(input.to, SUPPORT_EMAIL) }),
    })
    if (error) {
      await reportEmailFailure('first_order_code', error)
      return { id: null, error: error.message }
    }
    return { id: data?.id ?? null, error: null }
  } catch (err) {
    await reportEmailFailure('first_order_code', err)
    return { id: null, error: err instanceof Error ? err.message : String(err) }
  }
}

export async function addSignupContact(email: string): Promise<string | null> {
  const segmentId = process.env.RESEND_SIGNUP_SEGMENT_ID
  const resend = getResend()
  const created = await resend.contacts.create({ email, unsubscribed: false })
  if (created.error && !/already exists/i.test(created.error.message)) {
    throw new Error(`contact: ${created.error.message}`)
  }
  if (segmentId) {
    const added = await resend.contacts.segments.add({ email, segmentId })
    if (added.error) throw new Error(`segment: ${added.error.message}`)
  }
  return created.data?.id ?? null
}
