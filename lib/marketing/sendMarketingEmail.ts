import { getResend } from '@/lib/email/resend'
import { emailFrom, emailReplyTo } from '@/lib/email/layout'
import { SUPPORT_EMAIL } from '@/lib/shop/siteInfo'
import { listUnsubscribeHeaders } from './unsubscribeToken'

export async function sendMarketingEmail(input: {
  to: string
  subject: string
  html: string
  text: string
  idempotencyKey: string
}): Promise<{ id: string | null; error: string | null }> {
  try {
    const { data, error } = await getResend().emails.send(
      {
        from: emailFrom(),
        to: input.to,
        replyTo: emailReplyTo(),
        subject: input.subject,
        html: input.html,
        text: input.text,
        headers: listUnsubscribeHeaders(input.to, SUPPORT_EMAIL),
      },
      { idempotencyKey: input.idempotencyKey }
    )
    if (error) return { id: null, error: error.message }
    return { id: data?.id ?? null, error: null }
  } catch (err) {
    return { id: null, error: err instanceof Error ? err.message : String(err) }
  }
}
