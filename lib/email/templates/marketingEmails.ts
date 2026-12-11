import {
  button,
  escapeHtml,
  footerLink,
  image,
  mutedParagraph,
  paragraph,
  renderLayout,
  siteUrl,
} from '../layout'
import { SUPPORT_EMAIL } from '@/lib/shop/siteInfo'

export interface MarketingCode {
  code: string
  percentOff: number
  expiresAt: Date
}

interface RecoveryItem {
  name: string
  size: string
  color: string | null
  quantity: number
  thumbnailUrl: string | null
}

interface CheckoutRecoveryData {
  step: 1 | 2
  items: RecoveryItem[]
  recoveryUrl: string
  code: MarketingCode | null
  unsubscribeUrl: string
}

interface SavedDesignData {
  step: 1 | 2
  productName: string
  mockupUrl: string | null
  designUrl: string
  linkExpiresAt: Date
  code: MarketingCode | null
  unsubscribeUrl: string
}

interface RenderedEmail {
  subject: string
  html: string
  text: string
}

const DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

function siteHost() {
  return siteUrl().replace(/^https?:\/\//, '')
}

function senderLine() {
  const postal = process.env.MARKETING_POSTAL_ADDRESS?.trim()
  return ['Motor Element', siteHost(), SUPPORT_EMAIL, postal].filter(Boolean).join(' · ')
}

export function marketingFooterHtml(unsubscribeUrl: string, reason: string) {
  return [
    escapeHtml(reason),
    '<br />',
    escapeHtml(senderLine()),
    '<br />',
    footerLink('Unsubscribe from marketing emails', unsubscribeUrl),
    escapeHtml(". Order and shipping emails aren't affected."),
  ].join('')
}

export function marketingFooterText(unsubscribeUrl: string, reason: string) {
  return ['', '—', reason, senderLine(), `Unsubscribe: ${unsubscribeUrl}`].join('\n')
}

function codeBlock(code: string) {
  return `<p style="margin:0 0 20px;"><span style="display:inline-block;padding:14px 22px;border:2px dashed #DC2626;border-radius:6px;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:22px;font-weight:700;letter-spacing:0.12em;color:#0A0A0A;">${escapeHtml(code)}</span></p>`
}

function codeHtml(code: MarketingCode) {
  return [
    paragraph(`Here's ${code.percentOff}% off to help you decide. Enter this code at checkout:`),
    codeBlock(code.code),
    mutedParagraph(
      `Single use, valid until ${DATE_FORMAT.format(code.expiresAt)}. Can't be combined with other codes.`
    ),
  ].join('')
}

function codeText(code: MarketingCode) {
  return `${code.percentOff}% off with code ${code.code} (single use, valid until ${DATE_FORMAT.format(code.expiresAt)}).`
}

function itemLabel(item: RecoveryItem) {
  const meta = [item.size, item.color].filter(Boolean).join(' · ')
  return `${item.quantity > 1 ? `${item.quantity} × ` : ''}${item.name}${meta ? ` (${meta})` : ''}`
}

function itemsHtml(items: RecoveryItem[]) {
  const withImage = items.find((item) => item.thumbnailUrl)
  return [
    withImage?.thumbnailUrl ? image(withImage.thumbnailUrl, withImage.name) : '',
    `<ul style="margin:0 0 20px;padding-left:20px;font-size:15px;line-height:1.6;color:#1A1A1A;">${items
      .map((item) => `<li>${escapeHtml(itemLabel(item))}</li>`)
      .join('')}</ul>`,
  ].join('')
}

export function renderCheckoutRecoveryEmail(data: CheckoutRecoveryData): RenderedEmail {
  const reason = "You're getting this because you started a checkout on motorelement.com."
  const first = data.step === 1
  const heading = first ? 'Your custom design is waiting' : 'Still thinking it over?'
  const subject = first
    ? 'You left your custom design behind'
    : data.code
      ? `${data.code.percentOff}% off your custom design`
      : 'Your custom design is still waiting'
  const intro = first
    ? "You didn't quite finish checking out. Your design is saved, so you can pick up right where you left off."
    : "Your design is still saved and ready to print. Finish your order whenever you're ready."
  const bodyHtml = [
    paragraph(intro),
    itemsHtml(data.items),
    data.code ? codeHtml(data.code) : '',
    button('Complete your order', data.recoveryUrl),
    mutedParagraph('This checkout link works for 30 days. Questions? Just reply to this email.'),
  ].join('')
  return {
    subject,
    html: renderLayout({
      preheader: first
        ? 'Your custom design is saved. Finish your order in one click.'
        : data.code
          ? `Use ${data.code.code} for ${data.code.percentOff}% off.`
          : 'Your custom design is saved and ready to print.',
      eyebrow: first ? 'Your design' : 'Last reminder',
      heading,
      bodyHtml,
      footerHtml: marketingFooterHtml(data.unsubscribeUrl, reason),
    }),
    text: [
      heading,
      '',
      intro,
      '',
      ...data.items.map((item) => `- ${itemLabel(item)}`),
      '',
      data.code ? codeText(data.code) : null,
      `Complete your order: ${data.recoveryUrl}`,
      marketingFooterText(data.unsubscribeUrl, reason),
    ]
      .filter((line) => line !== null)
      .join('\n'),
  }
}

export function renderSavedDesignEmail(data: SavedDesignData): RenderedEmail {
  const reason = 'You asked us to email you this design on motorelement.com.'
  const first = data.step === 1
  const heading = first ? 'Here’s your design' : 'Your design is still saved'
  const subject = first
    ? `Your ${data.productName} design`
    : data.code
      ? `${data.code.percentOff}% off your ${data.productName} design`
      : `Your ${data.productName} design is still saved`
  const intro = first
    ? `Here's the ${data.productName} you designed. Open the link to pick up where you left off: your illustration, background and text are all saved.`
    : `Your ${data.productName} design is saved and ready to print. Open it to make final tweaks or check out.`
  const expires = DATE_FORMAT.format(data.linkExpiresAt)
  const bodyHtml = [
    paragraph(intro),
    data.mockupUrl ? image(data.mockupUrl, `Your ${data.productName} design`) : '',
    data.code ? codeHtml(data.code) : '',
    button(first ? 'Open my design' : 'Finish my design', data.designUrl),
    mutedParagraph(`Your saved design link works until ${expires}.`),
  ].join('')
  return {
    subject,
    html: renderLayout({
      preheader: first
        ? 'Your saved design, ready when you are.'
        : data.code
          ? `Use ${data.code.code} for ${data.code.percentOff}% off.`
          : 'Your saved design is ready when you are.',
      eyebrow: first ? 'Saved design' : 'Reminder',
      heading,
      bodyHtml,
      footerHtml: marketingFooterHtml(data.unsubscribeUrl, reason),
    }),
    text: [
      heading,
      '',
      intro,
      '',
      data.code ? codeText(data.code) : null,
      `Open your design: ${data.designUrl}`,
      `Link works until ${expires}.`,
      marketingFooterText(data.unsubscribeUrl, reason),
    ]
      .filter((line) => line !== null)
      .join('\n'),
  }
}
