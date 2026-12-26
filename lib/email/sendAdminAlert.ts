import { getResend, reportEmailFailure } from './resend'
import { button, detailsTable, emailFrom, escapeHtml, renderLayout, siteUrl } from './layout'

type AlertLine = [string, string | number | null | undefined]

export async function sendAdminAlert({
  subject,
  orderId,
  giftCardId,
  link,
  lines,
}: {
  subject: string
  orderId?: string | null
  giftCardId?: string | null
  link?: { label: string; path: string }
  lines: AlertLine[]
}): Promise<boolean> {
  const to = process.env.ADMIN_ALERT_EMAIL || process.env.DESIGNER_EMAIL

  if (!to) {
    console.error('[admin-alert] ADMIN_ALERT_EMAIL is not set; alert not sent', subject)
    return false
  }

  const allLines: AlertLine[] = [...(orderId ? [['Order', orderId] as AlertLine] : []), ...lines]
  const rows = allLines
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([label, value]) => [label, String(value)] as [string, string])

  const target = link
    ? { label: link.label, url: `${siteUrl()}${link.path}` }
    : giftCardId
    ? { label: 'Open gift card', url: `${siteUrl()}/admin/gift-cards/${giftCardId}` }
    : orderId
      ? { label: 'Open order', url: `${siteUrl()}/admin/orders/${orderId}` }
      : null
  const html = renderLayout({
    preheader: subject,
    eyebrow: 'Admin alert',
    heading: subject,
    bodyHtml: [
      detailsTable(
        rows.map(([label, value]) => [
          label,
          `<span style="white-space:pre-wrap;word-break:break-word;">${escapeHtml(value)}</span>`,
        ])
      ),
      target ? `<div style="margin-top:20px;">${button(target.label, target.url)}</div>` : '',
    ].join(''),
    footerText: `Sent automatically by Motor Element at ${new Date().toISOString()}.`,
  })
  const text = [
    subject,
    '',
    ...rows.map(([label, value]) => `${label}: ${value}`),
    ...(target ? ['', `Admin: ${target.url}`] : []),
  ].join('\n')

  try {
    const { error } = await getResend().emails.send({
      from: emailFrom(),
      to: [to],
      subject: `[Motor Element] ${subject}`,
      html,
      text,
      tags: [{ name: 'type', value: 'admin_alert' }],
    })
    if (error) {
      console.error('[admin-alert] Resend error', error)
      await reportEmailFailure('admin_alert', error)
      return false
    }
    return true
  } catch (err) {
    console.error('[admin-alert] send failed', err instanceof Error ? err.message : err)
    await reportEmailFailure('admin_alert', err)
    return false
  }
}
