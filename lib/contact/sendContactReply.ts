import { getResend, reportEmailFailure } from '@/lib/email/resend'
import { emailFrom, emailReplyTo, escapeHtml, renderLayout } from '@/lib/email/layout'
import { getContactMessage, setContactMessageStatus } from '@/lib/supabase/queries/contactMessages'
import { createContactReply, finishContactReply } from '@/lib/supabase/queries/contactReplies'
import type { ContactMessage } from '@/types/customer'

const textStyle = 'font-size:15px;line-height:1.6;white-space:pre-wrap;word-break:break-word;'

export function renderContactReply(message: Pick<ContactMessage, 'subject' | 'message'>, body: string) {
  const topic = message.subject || 'Your message to Motor Element'
  const subject = /^re:/i.test(topic) ? topic : `Re: ${topic}`
  return {
    subject,
    html: renderLayout({
      preheader: body.slice(0, 90),
      heading: topic,
      bodyHtml: [
        `<div style="${textStyle}">${escapeHtml(body)}</div>`,
        `<div style="margin-top:24px;padding-left:14px;border-left:3px solid #E5E7EB;color:#6B7280;${textStyle}">${escapeHtml(message.message)}</div>`,
      ].join(''),
    }),
    text: [body, '', ...message.message.split('\n').map((line) => `> ${line}`)].join('\n'),
  }
}

export async function sendContactReply(
  messageId: string,
  body: string,
  sentBy: string
): Promise<{ error: string | null }> {
  const { data: message, error } = await getContactMessage(messageId)
  if (error) return { error }
  if (!message) return { error: 'Message not found.' }
  if (message.email === 'redacted@invalid') return { error: 'This customer was anonymised.' }

  const reply = await createContactReply({ messageId, body, sentBy })
  if (!reply.id) return { error: reply.error ?? 'Could not save the reply.' }

  try {
    const { error: sendError } = await getResend().emails.send(
      {
        from: emailFrom(),
        to: [message.email],
        replyTo: emailReplyTo(),
        ...renderContactReply(message, body),
        tags: [{ name: 'type', value: 'contact_reply' }],
      },
      { idempotencyKey: `contact-reply/${reply.id}` }
    )
    if (sendError) throw new Error(sendError.message)
  } catch (err) {
    const failure = err instanceof Error ? err.message : String(err)
    await finishContactReply(reply.id, failure)
    await reportEmailFailure('contact_reply', err)
    return { error: `The reply was not sent: ${failure.slice(0, 200)}` }
  }

  await finishContactReply(reply.id, null)
  await setContactMessageStatus(messageId, 'replied', sentBy)
  return { error: null }
}
