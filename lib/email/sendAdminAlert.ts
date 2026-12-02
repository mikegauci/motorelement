import { getResend } from './resend'

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export async function sendAdminAlert({
  subject,
  lines,
}: {
  subject: string
  lines: Array<[string, string | number | null | undefined]>
}): Promise<boolean> {
  const to = process.env.ADMIN_ALERT_EMAIL || process.env.DESIGNER_EMAIL
  const from = process.env.EMAIL_FROM || 'Motor Element <onboarding@resend.dev>'

  if (!to) {
    console.error('[admin-alert] ADMIN_ALERT_EMAIL is not set; alert not sent', subject)
    return false
  }

  const rows = lines
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 12px 4px 0;color:#555;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:4px 0;white-space:pre-wrap;">${escapeHtml(String(value))}</td></tr>`
    )
    .join('')

  try {
    const { error } = await getResend().emails.send({
      from,
      to: [to],
      subject: `[Motor Element] ${subject}`,
      html: `<div style="font-family:Arial,sans-serif;line-height:1.5;color:#111;"><h2>${escapeHtml(subject)}</h2><table>${rows}</table></div>`,
    })
    if (error) {
      console.error('[admin-alert] Resend error', error)
      return false
    }
    return true
  } catch (err) {
    console.error('[admin-alert] send failed', err instanceof Error ? err.message : err)
    return false
  }
}
