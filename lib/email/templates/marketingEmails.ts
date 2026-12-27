import {
  button,
  escapeHtml,
  footerLink,
  htmlParagraph,
  image,
  link,
  mutedParagraph,
  paragraph,
  renderLayout,
  siteUrl,
} from '../layout'
import { SUPPORT_EMAIL } from '../../shop/siteInfo'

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

export function senderLine() {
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
  return ['', '', reason, senderLine(), `Unsubscribe: ${unsubscribeUrl}`].join('\n')
}

export function codeLine(code: string) {
  return `<p style="margin:0 0 20px;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:18px;font-weight:700;letter-spacing:0.08em;color:#0A0A0A;">${escapeHtml(code)}</p>`
}

export function plainLink(url: string) {
  return `<p style="margin:-12px 0 20px;font-size:13px;line-height:1.6;word-break:break-all;">${link(url, url)}</p>`
}

export function savedCodeUrl(code: string) {
  return `${siteUrl()}/products?code=${encodeURIComponent(code)}`
}

function codeBlock(code: string) {
  return `<p style="margin:0 0 20px;"><span style="display:inline-block;padding:14px 22px;border:2px dashed #DC2626;border-radius:6px;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:22px;font-weight:700;letter-spacing:0.12em;color:#0A0A0A;">${escapeHtml(code)}</span></p>`
}

function codeHtml(code: MarketingCode, intro = `Here's ${code.percentOff}% off to help you decide. Enter this code at checkout:`) {
  return [
    paragraph(intro),
    codeBlock(code.code),
    mutedParagraph(
      `Single use, valid until ${DATE_FORMAT.format(code.expiresAt)}. Can't be combined with other codes.`
    ),
  ].join('')
}

function codeText(code: MarketingCode) {
  return `${code.percentOff}% off with code ${code.code} (single use, valid until ${DATE_FORMAT.format(code.expiresAt)}).`
}

function itemParts(item: RecoveryItem) {
  const meta = [item.size, item.color].filter(Boolean).join(' · ')
  return {
    quantity: item.quantity > 1 ? `${item.quantity} × ` : '',
    meta: meta ? ` (${meta})` : '',
  }
}

function itemLabel(item: RecoveryItem) {
  const { quantity, meta } = itemParts(item)
  return `${quantity}${item.name}${meta}`
}

function itemLabelHtml(item: RecoveryItem) {
  const { quantity, meta } = itemParts(item)
  return `${escapeHtml(quantity)}<strong>${escapeHtml(item.name)}</strong>${escapeHtml(meta)}`
}

function itemsHtml(items: RecoveryItem[]) {
  const withImage = items.find((item) => item.thumbnailUrl)
  return [
    withImage?.thumbnailUrl ? image(withImage.thumbnailUrl, withImage.name) : '',
    `<ul style="margin:0 0 20px;padding-left:20px;font-size:15px;line-height:1.6;color:#1A1A1A;">${items
      .map((item) => `<li>${itemLabelHtml(item)}</li>`)
      .join('')}</ul>`,
  ].join('')
}

function singleProductName(items: RecoveryItem[]) {
  const names = Array.from(new Set(items.map((item) => item.name)))
  return names.length === 1 ? names[0] : null
}

export function renderCheckoutRecoveryEmail(data: CheckoutRecoveryData): RenderedEmail {
  const first = data.step === 1
  const reason = first
    ? "You're getting this because you started a checkout on motorelement.com."
    : "You're getting this because you started a checkout on motorelement.com and agreed to emails about offers."
  const productName = singleProductName(data.items)
  const designName = productName ? `${productName} design` : 'custom design'
  const heading = first ? 'Your custom design is waiting' : 'Still thinking it over?'
  const subject = first
    ? `You left your ${designName} behind`
    : data.code
      ? `${data.code.percentOff}% off your ${designName}`
      : `Your ${designName} is still waiting`
  const introParts = first
    ? ["You didn't quite finish checking out. Your ", ' is saved, so you can pick up right where you left off.']
    : ['Your ', " is still saved and ready to print. Finish your order whenever you're ready."]
  const introName = productName ? `${productName} design` : 'design'
  const intro = introParts.join(introName)
  const introHtml = introParts
    .map((part) => escapeHtml(part))
    .join(productName ? `<strong>${escapeHtml(productName)}</strong> design` : 'design')
  const bodyHtml = [
    htmlParagraph(introHtml),
    itemsHtml(data.items),
    data.code ? codeHtml(data.code) : '',
    button('Complete your order', data.recoveryUrl),
    mutedParagraph('This checkout link works for 30 days. Questions? Just reply to this email.'),
  ].join('')
  return {
    subject,
    html: renderLayout({
      preheader: first
        ? `Your ${designName} is saved. Finish your order in one click.`
        : data.code
          ? `Use ${data.code.code} for ${data.code.percentOff}% off your ${designName}.`
          : `Your ${designName} is saved and ready to print.`,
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
      ? `${data.code.percentOff}% off your ${data.productName}`
      : `Your ${data.productName} design is still saved`
  const introParts = first
    ? [`Here's the `, ` you designed. Open the link to pick up where you left off: your illustration, background and text are all saved.`]
    : ['Your ', ' design is saved and ready to print. Open it to make final tweaks or check out.']
  const intro = introParts.join(data.productName)
  const introHtml = introParts
    .map((part) => escapeHtml(part))
    .join(`<strong>${escapeHtml(data.productName)}</strong>`)
  const expires = DATE_FORMAT.format(data.linkExpiresAt)
  const bodyHtml = [
    htmlParagraph(introHtml),
    data.mockupUrl ? image(data.mockupUrl, `Your ${data.productName} design`) : '',
    data.code
      ? codeHtml(
          data.code,
          `Here's ${data.code.percentOff}% off your first order. Open your design with the button below and the code is added at checkout for you, or enter it yourself:`
        )
      : '',
    button(first ? 'Open my design' : 'Finish my design', data.designUrl),
    mutedParagraph(`Your saved design link works until ${expires}.`),
  ].join('')
  return {
    subject,
    html: renderLayout({
      preheader: first
        ? `Your ${data.productName} design, ready when you are.`
        : data.code
          ? `Use ${data.code.code} for ${data.code.percentOff}% off your ${data.productName}.`
          : `Your ${data.productName} design is ready when you are.`,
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

interface ReviewRequestData {
  firstName: string | null
  productName: string | null
  thumbnailUrl: string | null
  reviewUrl: string
  shareUrl: string | null
  rewardPercentOff: number
  unsubscribeUrl: string
}

function greeting(firstName: string | null) {
  return firstName ? `Hi ${firstName},` : 'Hi,'
}

export function renderReviewRequestEmail(data: ReviewRequestData): RenderedEmail {
  const reason = "You're getting this because you ordered from motorelement.com."
  const thing = data.productName ?? 'order'
  const subject = data.productName ? `How's your ${data.productName}?` : 'How did your order turn out?'
  const heading = data.productName ? `How's your ${data.productName}?` : 'How did your order turn out?'
  const intro = `Your ${thing} should have arrived a few days ago. I'd love to hear what you think of it. It only takes a minute, and good or bad, it helps us and other drivers.`
  const introHtml = [
    escapeHtml('Your '),
    data.productName ? `<strong>${escapeHtml(data.productName)}</strong>` : 'order',
    escapeHtml(
      " should have arrived a few days ago. I'd love to hear what you think of it. It only takes a minute, and good or bad, it helps us and other drivers."
    ),
  ].join('')
  const thanks = `As a thank-you for any honest review, whatever the rating, we'll email you a code for ${data.rewardPercentOff}% off your next order.`
  const bodyHtml = [
    paragraph(greeting(data.firstName)),
    htmlParagraph(introHtml),
    data.thumbnailUrl ? image(data.thumbnailUrl, data.productName ?? 'Your order') : '',
    paragraph(thanks),
    button('Leave a review', data.reviewUrl),
    mutedParagraph("No account needed. The link works for 60 days. If something isn't right with your order, just reply and we'll sort it out."),
    data.shareUrl ? htmlParagraph(`Happy with your artwork? ${link('Show it off', data.shareUrl)} with a link or picture for your friends.`) : '',
  ].join('')
  return {
    subject,
    html: renderLayout({
      preheader: `Tell us what you think of your ${thing}. It takes a minute.`,
      heading,
      bodyHtml,
      footerHtml: marketingFooterHtml(data.unsubscribeUrl, reason),
    }),
    text: [
      heading,
      '',
      greeting(data.firstName),
      '',
      intro,
      '',
      thanks,
      '',
      `Leave a review: ${data.reviewUrl}`,
      '',
      "If something isn't right with your order, just reply and we'll sort it out.",
      ...(data.shareUrl ? ['', `Happy with your artwork? Show it off with a link or picture for your friends: ${data.shareUrl}`] : []),
      marketingFooterText(data.unsubscribeUrl, reason),
    ].join('\n'),
  }
}

interface ReviewRewardData {
  firstName: string | null
  code: MarketingCode
  unsubscribeUrl: string
}

export function renderReviewRewardEmail(data: ReviewRewardData): RenderedEmail {
  const reason = "You're getting this because you reviewed your order on motorelement.com."
  const expires = DATE_FORMAT.format(data.code.expiresAt)
  const url = savedCodeUrl(data.code.code)
  const heading = 'Thanks for your review'
  const intro = `Thanks for taking the time to review your order. Here's your code for ${data.code.percentOff}% off your next order. It works once, until ${expires}, and can't be combined with other codes.`
  const howTo =
    'Open the shop with the link below and the code is added at checkout for you. You can also type it in yourself.'
  const bodyHtml = [
    paragraph(greeting(data.firstName)),
    paragraph(intro),
    codeLine(data.code.code),
    paragraph(howTo),
    button('Open the shop', url),
    plainLink(url),
  ].join('')
  return {
    subject: `Thanks for your review. Your code: ${data.code.code}`,
    html: renderLayout({
      preheader: `Your thank-you code ${data.code.code} works until ${expires}.`,
      heading,
      bodyHtml,
      footerHtml: marketingFooterHtml(data.unsubscribeUrl, reason),
    }),
    text: [
      heading,
      '',
      greeting(data.firstName),
      '',
      intro,
      '',
      data.code.code,
      '',
      howTo,
      url,
      marketingFooterText(data.unsubscribeUrl, reason),
    ].join('\n'),
  }
}

interface FirstOrderReminderData {
  step: 1 | 2
  code: string
  expiresAt: Date
  unsubscribeUrl: string
}

export function renderFirstOrderReminderEmail(data: FirstOrderReminderData): RenderedEmail {
  const reason = "You're getting this because you asked for a first-order code on motorelement.com."
  const first = data.step === 1
  const expires = DATE_FORMAT.format(data.expiresAt)
  const url = savedCodeUrl(data.code)
  const heading = first ? 'Your code is still here' : `Your code ends on ${expires}`
  const subject = first ? 'Your Motor Element code is still waiting' : `Your Motor Element code ends ${expires}`
  const intro = first
    ? `Just a quick note in case it got buried: the code you asked for a few days ago is still yours. It works on your first order until ${expires}.`
    : `The first-order code you asked for ends on ${expires}. If you've been meaning to turn your car into a shirt, poster or mug, now's a good time.`
  const howTo = 'Open the shop with the link below and the code is added at checkout for you.'
  const bodyHtml = [
    paragraph(intro),
    codeLine(data.code),
    paragraph(howTo),
    button(first ? 'Open the shop' : 'Use my code', url),
    plainLink(url),
    mutedParagraph('Questions about a design? Just reply to this email.'),
  ].join('')
  return {
    subject,
    html: renderLayout({
      preheader: first
        ? `${data.code} still works until ${expires}.`
        : `${data.code} ends on ${expires}.`,
      heading,
      bodyHtml,
      footerHtml: marketingFooterHtml(data.unsubscribeUrl, reason),
    }),
    text: [
      heading,
      '',
      intro,
      '',
      data.code,
      '',
      howTo,
      url,
      marketingFooterText(data.unsubscribeUrl, reason),
    ].join('\n'),
  }
}

interface WinBackData {
  firstName: string | null
  productName: string | null
  thumbnailUrl: string | null
  code: MarketingCode
  unsubscribeUrl: string
}

export function renderWinBackEmail(data: WinBackData): RenderedEmail {
  const reason = "You're getting this because you ordered from motorelement.com and agreed to emails about offers."
  const expires = DATE_FORMAT.format(data.code.expiresAt)
  const url = savedCodeUrl(data.code.code)
  const heading = "It's been a while"
  const thing = data.productName ? `your ${data.productName}` : 'your last order'
  const introText = (name: string) =>
    `It's been a couple of months since ${name}. If there's another car in your garage, or a friend who'd love their own, here's ${data.code.percentOff}% off your next order.`
  const intro = introText(thing)
  const introHtml = data.productName
    ? [
        escapeHtml("It's been a couple of months since your "),
        `<strong>${escapeHtml(data.productName)}</strong>`,
        escapeHtml(
          `. If there's another car in your garage, or a friend who'd love their own, here's ${data.code.percentOff}% off your next order.`
        ),
      ].join('')
    : escapeHtml(intro)
  const howTo = `Open the shop with the link below and the code is added at checkout for you. It works once, until ${expires}, and can't be combined with other codes.`
  const bodyHtml = [
    paragraph(greeting(data.firstName)),
    htmlParagraph(introHtml),
    data.thumbnailUrl ? image(data.thumbnailUrl, data.productName ?? 'Your last order') : '',
    codeLine(data.code.code),
    paragraph(howTo),
    button('Open the shop', url),
    plainLink(url),
    mutedParagraph('Questions, or an idea for a design? Just reply to this email.'),
  ].join('')
  return {
    subject: `${data.code.percentOff}% off your next Motor Element order`,
    html: renderLayout({
      preheader: `Your code ${data.code.code} takes ${data.code.percentOff}% off until ${expires}.`,
      heading,
      bodyHtml,
      footerHtml: marketingFooterHtml(data.unsubscribeUrl, reason),
    }),
    text: [
      heading,
      '',
      greeting(data.firstName),
      '',
      intro,
      '',
      data.code.code,
      '',
      howTo,
      url,
      marketingFooterText(data.unsubscribeUrl, reason),
    ].join('\n'),
  }
}
