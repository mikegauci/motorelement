import { NextResponse } from 'next/server'
import { enforceRateLimits, ipRule, isSameOriginRequest } from '@/lib/api/rateLimit'
import { readJsonBody } from '@/lib/api/imageInput'
import { emailRateKey, padResponseTime } from '@/lib/api/timing'
import { sendCustomerSignInLink } from '@/lib/auth/customerSignIn'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_BODY_BYTES = 2 * 1024
const MIN_RESPONSE_MS = 1200
const EMAIL_PATTERN = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/
const GENERIC_OK = {
  ok: true,
  message: "If that email has orders or a creator account with us, a sign-in link is on its way. It expires in 1 hour.",
}

type MagicLinkBody = { email?: unknown; next?: unknown }

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const startedAt = Date.now()

  const limited = await enforceRateLimits([
    ipRule(request, 'magic-link', 5, 15 * 60, 'Too many sign-in requests. Please wait a few minutes and try again.'),
    ipRule(request, 'magic-link-daily', 20, 24 * 60 * 60, 'Too many sign-in requests today. Please try again tomorrow.'),
  ])
  if (limited) return limited

  const parsed = await readJsonBody<MagicLinkBody>(request, MAX_BODY_BYTES)
  if (parsed.response) return parsed.response
  const body = parsed.data ?? {}

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : ''
  if (!EMAIL_PATTERN.test(email)) {
    return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 })
  }

  const emailLimited = await enforceRateLimits([
    { key: emailRateKey('magic-link', email), limit: 3, windowSec: 60 * 60, message: 'A link was sent recently. Check your inbox, or try again in an hour.' },
  ])
  if (emailLimited) return emailLimited

  const result = await sendCustomerSignInLink(email, typeof body.next === 'string' ? body.next : undefined)
  await padResponseTime(startedAt, MIN_RESPONSE_MS)

  if (result === 'failed') {
    return NextResponse.json(
      { error: "We couldn't send a sign-in link right now. Please try again shortly." },
      { status: 503 },
    )
  }
  return NextResponse.json(GENERIC_OK)
}
