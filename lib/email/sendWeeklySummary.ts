import { getResend, reportEmailFailure } from './resend'
import {
  button,
  detailsTable,
  emailFrom,
  escapeHtml,
  formatPrice,
  renderLayout,
  sectionHeading,
  siteUrl,
} from './layout'
import type { ConversionRow } from '@/lib/analytics/visitors'

export interface WeekFigures {
  visitors: number | null
  orders: number
  revenue: number
  profit: number
}

export interface WeeklySummary {
  from: string
  to: string
  current: WeekFigures
  previous: WeekFigures
  sources: ConversionRow[]
  ordersToCheck: number
  newMessages: number
  ordersMissingCosts: number
}

function money(cents: number) {
  return cents < 0 ? `−${formatPrice(-cents)}` : formatPrice(cents)
}

function compared(current: number, previous: number, show: (value: number) => string) {
  return `${show(current)} (week before: ${show(previous)})`
}

function shortDate(day: string) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
}

export function renderWeeklySummary(summary: WeeklySummary) {
  const { current, previous } = summary
  const subject = `Your week: ${money(current.revenue)} in sales, ${current.orders} ${current.orders === 1 ? 'order' : 'orders'}`
  const period = `${shortDate(summary.from)} to ${shortDate(summary.to)}`
  const count = (value: number) => value.toLocaleString('en-US')
  const figures: Array<[string, string]> = [
    [
      'Visitors',
      current.visitors === null
        ? 'Not available'
        : previous.visitors === null
          ? count(current.visitors)
          : compared(current.visitors, previous.visitors, count),
    ],
    ['Orders', compared(current.orders, previous.orders, count)],
    ['Sales', compared(current.revenue, previous.revenue, money)],
    ['Profit', compared(current.profit, previous.profit, money)],
  ]
  const sources = summary.sources.slice(0, 5).map(
    (row) =>
      [
        row.label,
        `${count(row.visitors)} visitors, ${count(row.orders)} orders, ${money(row.revenue)}`,
      ] as [string, string]
  )
  const attention: Array<[string, string]> = [
    ['Orders to check', String(summary.ordersToCheck)],
    ['New messages', String(summary.newMessages)],
  ]
  const note =
    summary.ordersMissingCosts > 0
      ? `Profit is not final: ${summary.ordersMissingCosts} order(s) are still waiting for exact costs.`
      : null
  const url = `${siteUrl()}/admin`
  const table = (rows: Array<[string, string]>) =>
    detailsTable(rows.map(([label, value]) => [label, escapeHtml(value)]))

  const html = renderLayout({
    preheader: `${period}: ${money(current.profit)} profit`,
    eyebrow: 'Weekly summary',
    heading: period,
    bodyHtml: [
      table(figures),
      note ? `<p style="margin:12px 0 0;font-size:13px;color:#6B7280;">${escapeHtml(note)}</p>` : '',
      sources.length > 0 ? sectionHeading('Top sources') + table(sources) : '',
      sectionHeading('Needs attention'),
      table(attention),
      `<div style="margin-top:20px;">${button('Open admin', url)}</div>`,
    ].join(''),
    footerText: 'Sent every Monday. Sales are web and Etsy orders in USD.',
  })
  const lines = (rows: Array<[string, string]>) => rows.map(([label, value]) => `${label}: ${value}`)
  const text = [
    period,
    '',
    ...lines(figures),
    ...(note ? [note] : []),
    ...(sources.length > 0 ? ['', 'Top sources', ...lines(sources)] : []),
    '',
    'Needs attention',
    ...lines(attention),
    '',
    url,
  ].join('\n')
  return { subject, html, text }
}

export async function sendWeeklySummary(summary: WeeklySummary): Promise<'sent' | 'no_recipient'> {
  const to = process.env.ADMIN_ALERT_EMAIL
  if (!to) return 'no_recipient'
  const { error } = await getResend().emails.send(
    {
      from: emailFrom(),
      to: [to],
      ...renderWeeklySummary(summary),
      tags: [{ name: 'type', value: 'weekly_summary' }],
    },
    { idempotencyKey: `weekly-summary/${summary.from}` }
  )
  if (error) {
    await reportEmailFailure('weekly_summary', error)
    throw new Error(error.message)
  }
  return 'sent'
}
