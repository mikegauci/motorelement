import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import { enforceRateLimits, ipRule, isSameOriginRequest } from '@/lib/api/rateLimit'
import { readJsonBody } from '@/lib/api/imageInput'
import { SavedDesignError, saveDesignAndEmail } from '@/lib/marketing/savedDesigns'
import { hasUnsubscribeSecret } from '@/lib/marketing/unsubscribeToken'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const MAX_BODY_BYTES = 400 * 1024
const EMAIL_PATTERN = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/

type SaveDesignBody = {
  email?: unknown
  website?: unknown
  productSlug?: unknown
  colorTitle?: unknown
  sizeTitle?: unknown
  snapshot?: unknown
  mockupUrl?: unknown
}

function optionalString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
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

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const limited = await enforceRateLimits([
    ipRule(request, 'save-design', 5, 15 * 60, 'Too many tries. Please wait a few minutes and try again.'),
    ipRule(request, 'save-design-daily', 20, 24 * 60 * 60, 'Too many tries today. Please try again tomorrow.'),
  ])
  if (limited) return limited

  const parsed = await readJsonBody<SaveDesignBody>(request, MAX_BODY_BYTES)
  if (parsed.response) return parsed.response
  const body = parsed.data ?? {}

  if (typeof body.website === 'string' && body.website.trim()) {
    return NextResponse.json({ ok: true })
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : ''
  if (!EMAIL_PATTERN.test(email)) {
    return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 })
  }
  const productSlug = optionalString(body.productSlug)
  if (!productSlug || !/^[a-z0-9-]{1,120}$/.test(productSlug)) {
    return NextResponse.json({ error: 'Unknown product.' }, { status: 400 })
  }
  if (!hasUnsubscribeSecret()) {
    console.error('[save-design] MARKETING_UNSUBSCRIBE_SECRET is not set')
    return NextResponse.json({ error: "We couldn't email your design right now." }, { status: 503 })
  }

  const emailLimited = await enforceRateLimits([
    {
      key: `save-design:email:${email}`,
      limit: 5,
      windowSec: 24 * 60 * 60,
      message: "You've saved a few designs today. Check your inbox, or try again tomorrow.",
    },
  ])
  if (emailLimited) return emailLimited

  try {
    const ip = clientIp(request)
    const result = await saveDesignAndEmail({
      email,
      productSlug,
      colorTitle: optionalString(body.colorTitle),
      sizeTitle: optionalString(body.sizeTitle),
      snapshot: body.snapshot,
      mockupUrl: optionalString(body.mockupUrl),
      ipHash: ip ? hashValue(ip) : null,
    })
    if (result.status === 'failed') {
      console.error('[save-design] email failed:', result.error)
      return NextResponse.json(
        { error: "Your design is saved, but we couldn't send the email. Please try again." },
        { status: 502 }
      )
    }
    return NextResponse.json({ ok: true })
  } catch (error) {
    if (error instanceof SavedDesignError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error('[save-design] failed:', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: "We couldn't save your design. Please try again." }, { status: 500 })
  }
}
