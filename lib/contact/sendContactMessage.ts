import { getResend, reportEmailFailure } from '@/lib/email/resend'
import { detailsTable, emailFrom, escapeHtml, renderLayout } from '@/lib/email/layout'
import { SUPPORT_EMAIL } from '@/lib/shop/siteInfo'

export type ContactMessage = {
  name: string
  email: string
  orderNumber: string | null
  subject: string | null
  message: string
}

function contactInbox() {
  return process.env.CONTACT_EMAIL?.trim() || SUPPORT_EMAIL
}

export async function sendContactMessage(contact: ContactMessage, messageId: string | null) {
  const subjectLine = contact.subject || 'New contact form message'
  const rows: Array<[string, string]> = [
    ['Name', contact.name],
    ['Email', contact.email],
    ...(contact.orderNumber ? [['Order', contact.orderNumber] as [string, string]] : []),
    ...(messageId ? [['Ref', messageId] as [string, string]] : []),
  ]

  const html = renderLayout({
    preheader: `${contact.name}: ${contact.message.slice(0, 80)}`,
    eyebrow: 'Contact form',
    heading: subjectLine,
    bodyHtml: [
      detailsTable(rows.map(([label, value]) => [label, escapeHtml(value)])),
      `<div style="margin-top:20px;padding:16px;border:1px solid #E5E7EB;border-radius:6px;font-size:15px;line-height:1.6;white-space:pre-wrap;word-break:break-word;">${escapeHtml(contact.message)}</div>`,
    ].join(''),
    footerText: 'Reply to this email to answer the customer directly.',
  })
  const text = [
    subjectLine,
    '',
    ...rows.map(([label, value]) => `${label}: ${value}`),
    '',
    contact.message,
  ].join('\n')

  const { error } = await getResend().emails.send({
    from: emailFrom(),
    to: [contactInbox()],
    replyTo: contact.email,
    subject: `[Contact] ${subjectLine}`,
    html,
    text,
    tags: [{ name: 'type', value: 'contact_form' }],
  })
  if (error) {
    await reportEmailFailure('contact', error)
    throw new Error(error.message)
  }
}
