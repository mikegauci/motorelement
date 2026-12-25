import {
  button,
  detailsTable,
  escapeHtml,
  htmlParagraph,
  link,
  mutedParagraph,
  paragraph,
  renderLayout,
  siteUrl,
} from '../layout'
import { formatDay, formatGiftValue, GIFT_CARD_BALANCE_PATH, SEND_TIME } from '@/lib/giftCards/options'

interface GiftCardEmailDetails {
  reference: string
  amount: number
  recipientName: string
  recipientEmail: string
  senderName: string
  message: string | null
  deliverOn: string | null
  printUrl: string
}

const GIFT_CARD_IMAGE = '/images/gift-card.jpg'
const MONO = "'SFMono-Regular',Menlo,Consolas,'Courier New',monospace"

function multiline(value: string) {
  return escapeHtml(value).replace(/\n/g, '<br />')
}

function cardHtml(details: GiftCardEmailDetails, code: string) {
  const label = 'font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#A3A3A3;'
  const name = 'padding-top:4px;font-size:16px;font-weight:700;color:#FFFFFF;word-break:break-word;'
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0A0A0A" style="width:100%;margin:0 0 24px;background:#0A0A0A;border-radius:10px;overflow:hidden;">
<tr><td colspan="2" style="font-size:0;line-height:0;"><img src="${escapeHtml(`${siteUrl()}${GIFT_CARD_IMAGE}`)}" alt="Motor Element gift card" width="536" style="display:block;width:100%;height:auto;border:0;color:#FFFFFF;font-size:18px;line-height:1.6;font-weight:800;" /></td></tr>
<tr><td colspan="2" style="padding:28px 24px 20px;font-size:52px;line-height:1;font-weight:800;color:#FFFFFF;">${escapeHtml(formatGiftValue(details.amount))}</td></tr>
<tr>
<td width="50%" valign="top" style="padding:0 12px 20px 24px;${label}">To<div style="${name}letter-spacing:0;text-transform:none;">${escapeHtml(details.recipientName)}</div></td>
<td width="50%" valign="top" style="padding:0 24px 20px 12px;${label}">From<div style="${name}letter-spacing:0;text-transform:none;">${escapeHtml(details.senderName)}</div></td>
</tr>
<tr><td colspan="2" style="padding:16px 24px 20px;border-top:1px solid #2A2A2A;"><span style="${label}">Code</span><div style="padding-top:6px;font-family:${MONO};font-size:18px;font-weight:700;letter-spacing:0.06em;color:#FFFFFF;">${escapeHtml(code)}</div></td></tr>
</table>`
}

export function renderGiftCardDelivery(details: GiftCardEmailDetails & { code: string }) {
  const value = formatGiftValue(details.amount)
  const shopUrl = `${siteUrl()}/products`
  const balanceUrl = `${siteUrl()}${GIFT_CARD_BALANCE_PATH}`
  const heading = `${details.senderName} sent you a ${value} gift card`
  const howTo =
    'Turn a photo of your own car into a custom T-shirt, hoodie, mug or wall art. Enter the code at checkout to use your balance.'
  const terms = 'Your gift card never expires, and anything you don\'t spend stays on it. Keep the code private: anyone who has it can use the balance.'
  return {
    subject: `${details.senderName} sent you a ${value} Motor Element gift card`,
    html: renderLayout({
      preheader: `Hi ${details.recipientName}, your gift card is ready to use.`,
      eyebrow: "You've got a gift",
      heading,
      bodyHtml: [
        details.message
          ? `<div style="margin:0 0 24px;padding:14px 18px;border-left:3px solid #DC2626;background:#FAFAFA;font-size:15px;line-height:1.6;color:#1A1A1A;word-break:break-word;">${multiline(details.message)}</div>`
          : '',
        cardHtml(details, details.code),
        paragraph(howTo),
        button('Start designing', shopUrl),
        htmlParagraph(`${link('Print this card', details.printUrl)} &nbsp;·&nbsp; ${link('Check your balance', balanceUrl)}`),
        mutedParagraph(terms),
      ].join(''),
    }),
    text: [
      heading,
      '',
      ...(details.message ? [details.message, '', `From ${details.senderName}`, ''] : []),
      `Value: ${value}`,
      `Code: ${details.code}`,
      '',
      howTo,
      shopUrl,
      '',
      `Print this card: ${details.printUrl}`,
      `Check your balance: ${balanceUrl}`,
      '',
      terms,
    ].join('\n'),
  }
}

export function renderGiftCardReceipt(details: GiftCardEmailDetails) {
  const value = formatGiftValue(details.amount)
  const heading = 'Thanks for your gift card order'
  const delivery = details.deliverOn ? `${formatDay(details.deliverOn)}, ${SEND_TIME}` : 'Now'
  const intro = details.deliverOn
    ? `Your payment went through. We'll email the ${value} gift card to ${details.recipientName} on ${formatDay(details.deliverOn)}.`
    : `Your payment went through. We're emailing the ${value} gift card to ${details.recipientName} now.`
  const printNote =
    'You can also print the card and hand it over yourself. The printable version shows the full code, so keep this link private.'
  const help = 'Is the email address wrong? Reply to this email and we\'ll fix it.'
  const rows: Array<[string, string]> = [
    ['Reference', details.reference],
    ['Total', value],
    ['To', `${details.recipientName}\n${details.recipientEmail}`],
    ['From', details.senderName],
    ['Sends', delivery],
    ...(details.message ? [['Message', details.message] as [string, string]] : []),
  ]
  return {
    subject: `Your Motor Element gift card receipt (${details.reference})`,
    html: renderLayout({
      preheader: intro,
      eyebrow: 'Receipt',
      heading,
      bodyHtml: [
        paragraph(intro),
        detailsTable(rows.map(([label, text]) => [label, `<span style="word-break:break-word;">${multiline(text)}</span>`])),
        `<div style="margin-top:24px;">${paragraph(printNote)}</div>`,
        button('Print the gift card', details.printUrl),
        mutedParagraph(help),
      ].join(''),
    }),
    text: [
      heading,
      '',
      intro,
      '',
      ...rows.map(([label, text]) => `${label}: ${text.replace(/\n/g, '\n  ')}`),
      '',
      printNote,
      details.printUrl,
      '',
      help,
    ].join('\n'),
  }
}
