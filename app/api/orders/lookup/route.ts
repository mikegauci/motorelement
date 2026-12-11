import { NextResponse } from 'next/server'
import { enforceRateLimits, ipRule, isSameOriginRequest } from '@/lib/api/rateLimit'
import { readJsonBody } from '@/lib/api/imageInput'
import { emailRateKey, padResponseTime } from '@/lib/api/timing'
import { parseOrderNumber, toCustomerOrderViews } from '@/lib/orders/customerOrderView'
import { getCustomerOrdersByEmail } from '@/lib/supabase/queries/orders'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_BODY_BYTES = 4 * 1024
const MIN_RESPONSE_MS = 700
const EMAIL_PATTERN = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/
const NOT_FOUND = "We couldn't find an order matching those details. Check the email you used at checkout and the 8-character order number from your confirmation email."
const NO_STORE = { 'Cache-Control': 'no-store' }

type LookupBody = { email?: unknown; orderNumber?: unknown }

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const startedAt = Date.now()

  const limited = await enforceRateLimits([
    ipRule(request, 'order-lookup', 10, 15 * 60, 'Too many lookups. Please wait a few minutes and try again.'),
    ipRule(request, 'order-lookup-daily', 40, 24 * 60 * 60, 'Too many lookups today. Please contact us for help with your order.'),
  ])
  if (limited) return limited

  const parsed = await readJsonBody<LookupBody>(request, MAX_BODY_BYTES)
  if (parsed.response) return parsed.response
  const body = parsed.data ?? {}

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : ''
  const orderNumber = parseOrderNumber(body.orderNumber)
  if (!EMAIL_PATTERN.test(email) || !orderNumber) {
    await padResponseTime(startedAt, MIN_RESPONSE_MS)
    return NextResponse.json({ error: NOT_FOUND }, { status: 404, headers: NO_STORE })
  }

  const emailLimited = await enforceRateLimits([
    { key: emailRateKey('order-lookup', email), limit: 10, windowSec: 60 * 60, message: 'Too many lookups for this email. Please try again later.' },
  ])
  if (emailLimited) return emailLimited

  const { data: orders, error } = await getCustomerOrdersByEmail(email)
  if (error) {
    console.error('[order-lookup] query failed:', error)
    await padResponseTime(startedAt, MIN_RESPONSE_MS)
    return NextResponse.json(
      { error: 'Order lookup is temporarily unavailable. Please try again shortly.' },
      { status: 503, headers: NO_STORE },
    )
  }

  const match = (orders ?? []).find((order) => order.id.startsWith(orderNumber))
  if (!match) {
    await padResponseTime(startedAt, MIN_RESPONSE_MS)
    return NextResponse.json({ error: NOT_FOUND }, { status: 404, headers: NO_STORE })
  }

  const [order] = await toCustomerOrderViews([match])
  await padResponseTime(startedAt, MIN_RESPONSE_MS)
  return NextResponse.json({ order }, { headers: NO_STORE })
}
