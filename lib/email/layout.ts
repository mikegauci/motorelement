const BRAND_BLACK = '#0A0A0A'
const BRAND_RED = '#DC2626'
const TEXT = '#1A1A1A'
const MUTED = '#6B7280'
const RULE = '#E5E7EB'
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function emailFrom() {
  return process.env.EMAIL_FROM || 'Motor Element <onboarding@resend.dev>'
}

export function emailReplyTo() {
  return process.env.EMAIL_REPLY_TO || 'info@motorelement.com'
}

export function siteUrl() {
  const configured = process.env.SITE_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (configured) return configured.replace(/\/+$/, '')
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim()
  if (production) return `https://${production}`
  return 'http://localhost:3000'
}

export function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`
}

export function paragraph(text: string) {
  return htmlParagraph(escapeHtml(text))
}

export function htmlParagraph(html: string) {
  return `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${TEXT};">${html}</p>`
}

export function mutedParagraph(text: string) {
  return `<p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:${MUTED};">${escapeHtml(text)}</p>`
}

export function sectionHeading(text: string) {
  return `<h2 style="margin:28px 0 12px;font-size:13px;letter-spacing:0.12em;text-transform:uppercase;color:${MUTED};font-weight:600;">${escapeHtml(text)}</h2>`
}

export function image(src: string, alt: string, width = 360) {
  return `<p style="margin:0 0 20px;text-align:center;"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" width="${width}" style="display:inline-block;width:100%;max-width:${width}px;height:auto;border-radius:8px;border:1px solid ${RULE};" /></p>`
}

export function footerLink(label: string, href: string) {
  return `<a href="${escapeHtml(href)}" style="color:${MUTED};text-decoration:underline;">${escapeHtml(label)}</a>`
}

export function button(label: string, href: string) {
  const safeHref = escapeHtml(href)
  const safeLabel = escapeHtml(label)
  const outlook = `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${safeHref}" style="height:48px;v-text-anchor:middle;width:536px;" arcsize="13%" stroke="f" fillcolor="${BRAND_RED}"><w:anchorlock/><center style="color:#FFFFFF;font-family:Arial,sans-serif;font-size:15px;font-weight:600;">${safeLabel}</center></v:roundrect><![endif]-->`
  const webLink = `<!--[if !mso]><!--><a href="${safeHref}" style="display:block;padding:14px 22px;border-radius:6px;font-family:${FONT};font-size:15px;font-weight:600;line-height:20px;color:#FFFFFF;text-align:center;text-decoration:none;letter-spacing:0.02em;">${safeLabel}</a><!--<![endif]-->`
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:8px 0 24px;"><tr><td align="center" bgcolor="${BRAND_RED}" style="background:${BRAND_RED};border-radius:6px;">${outlook}${webLink}</td></tr></table>`
}

export function link(label: string, href: string) {
  return `<a href="${escapeHtml(href)}" style="color:${BRAND_RED};text-decoration:underline;">${escapeHtml(label)}</a>`
}

export function detailsTable(rows: Array<[string, string]>) {
  const body = rows
    .map(
      ([label, valueHtml]) =>
        `<tr><td style="width:1%;padding:6px 24px 6px 0;font-size:13px;color:${MUTED};vertical-align:top;white-space:nowrap;">${escapeHtml(label)}</td><td style="padding:6px 0;font-size:14px;color:${TEXT};vertical-align:top;">${valueHtml}</td></tr>`
    )
    .join('')
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">${body}</table>`
}

export function renderLayout({
  preheader,
  eyebrow,
  heading,
  bodyHtml,
  footerText,
  footerHtml,
}: {
  preheader: string
  eyebrow?: string
  heading: string
  bodyHtml: string
  footerText?: string
  footerHtml?: string
}) {
  const footer =
    footerText ??
    `Questions? Just reply to this email and we'll help. Motor Element · ${siteUrl().replace(/^https?:\/\//, '')}`
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="color-scheme" content="light" />
<meta name="supported-color-schemes" content="light" />
<title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background:#F3F4F6;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F3F4F6;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#FFFFFF;border-radius:8px;overflow:hidden;font-family:${FONT};">
<tr><td bgcolor="${BRAND_BLACK}" style="background-color:${BRAND_BLACK};background-image:linear-gradient(${BRAND_BLACK},${BRAND_BLACK});padding:10px 20px;border-bottom:3px solid ${BRAND_RED};">
<a href="${escapeHtml(siteUrl())}" style="display:block;width:214px;text-decoration:none;"><img src="${escapeHtml(`${siteUrl()}/motor-element-email.png`)}" alt="Motor Element" width="214" style="display:block;width:214px;max-width:100%;height:auto;border:0;outline:none;text-decoration:none;color:#FFFFFF;font-size:18px;font-weight:800;" /></a>
</td></tr>
<tr><td style="padding:32px;">
${eyebrow ? `<p style="margin:0 0 8px;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:${BRAND_RED};font-weight:700;">${escapeHtml(eyebrow)}</p>` : ''}
<h1 style="margin:0 0 20px;font-size:24px;line-height:1.3;color:${BRAND_BLACK};font-weight:800;">${escapeHtml(heading)}</h1>
${bodyHtml}
</td></tr>
<tr><td style="padding:20px 32px;background:#FAFAFA;border-top:1px solid ${RULE};">
<p style="margin:0;font-size:12px;line-height:1.6;color:${MUTED};">${footerHtml ?? escapeHtml(footer)}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`
}
