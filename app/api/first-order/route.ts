import { createHash } from 'node:crypto'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { enforceRateLimits, ipRule, isSameOriginRequest } from '@/lib/api/rateLimit'
import { readJsonBody } from '@/lib/api/imageInput'
import { getContent } from '@/lib/content/queries'
import { getSessionUser } from '@/lib/auth/admin'
import { SAVED_CODE_COOKIE } from '@/lib/conversion/savedCode'
import { isCreatorCode } from '@/lib/creators/codes'
import { hasPaidWebOrder, processFirstOrderSignup } from '@/lib/conversion/signup'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_BODY_BYTES = 4 * 1024
const EMAIL_PATTERN = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/
const NO_STORE = { 'Cache-Control': 'private, no-store' }

type SignupBody = {
  email?: unknown
  website?: unknown
}

function hashValue(value: string) {
  const salt = process.env.IP_HASH_SALT
  if (!salt) return null
  return createHash('sha256').update(`${salt}:${value}`).digest('hex')
}

function clientIp(request: Request) {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || request.headers.get('x-real-ip')?.trim()
    || null
}

export async function GET() {
  const content = await getContent('conversion')
  const savedCode = (await cookies()).get(SAVED_CODE_COOKIE)?.value ?? ''
  if (!content.firstOrderPopup || isCreatorCode(savedCode)) {
    return NextResponse.json({ eligible: false }, { headers: NO_STORE })
  }
  const user = await getSessionUser().catch(() => null)
  if (!user?.email) return NextResponse.json({ eligible: true }, { headers: NO_STORE })
  try {
    const customer = await hasPaidWebOrder(user.email.toLowerCase())
    return NextResponse.json({ eligible: !customer }, { headers: NO_STORE })
  } catch (error) {
    console.error('[first-order] eligibility check failed:', error instanceof Error ? error.message : error)
    return NextResponse.json({ eligible: false }, { headers: NO_STORE })
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const limited = await enforceRateLimits([
    ipRule(request, 'first-order', 5, 15 * 60, 'Too many tries. Please wait a few minutes and try again.'),
    ipRule(request, 'first-order-daily', 20, 24 * 60 * 60, 'Too many tries today. Please try again tomorrow.'),
  ])
  if (limited) return limited

  const parsed = await readJsonBody<SignupBody>(request, MAX_BODY_BYTES)
  if (parsed.response) return parsed.response
  const body = parsed.data ?? {}

  if (typeof body.website === 'string' && body.website.trim()) {
    return NextResponse.json({ ok: true })
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : ''
  if (!EMAIL_PATTERN.test(email)) {
    return NextResponse.json(
      { error: 'Please enter a valid email address.', fieldErrors: { email: 'Please enter a valid email address.' } },
      { status: 400 },
    )
  }

  const content = await getContent('conversion')
  if (!content.firstOrderPopup) {
    return NextResponse.json({ error: 'This offer has ended.' }, { status: 410 })
  }

  const emailKey = createHash('sha256').update(email).digest('hex').slice(0, 32)
  const emailLimited = await enforceRateLimits([
    {
      key: `first-order:email:${emailKey}`,
      limit: 3,
      windowSec: 24 * 60 * 60,
      message: 'We already sent a code to this address. Check your inbox and spam folder.',
    },
  ])
  if (emailLimited) return emailLimited

  try {
    const ip = clientIp(request)
    const outcome = await processFirstOrderSignup(email, ip ? hashValue(ip) : null)
    if (outcome === 'failed') {
      return NextResponse.json(
        { error: 'We couldn\'t send your code right now. Please try again in a few minutes.' },
        { status: 502 },
      )
    }
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[first-order] signup failed:', error instanceof Error ? error.message : error)
    return NextResponse.json(
      { error: 'Something went wrong. Please try again in a few minutes.' },
      { status: 500 },
    )
  }
}
