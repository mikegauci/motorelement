import { NextResponse } from 'next/server'
import { enforceRateLimits, ipRule } from '@/lib/api/rateLimit'
import { suppressMarketing } from '@/lib/marketing/suppression'
import { verifyUnsubscribeToken } from '@/lib/marketing/unsubscribeToken'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'private, no-store' }

export async function GET(request: Request) {
  const url = new URL(request.url)
  const target = new URL('/unsubscribe', url.origin)
  target.search = url.search
  return NextResponse.redirect(target, 303)
}

export async function POST(request: Request) {
  const limited = await enforceRateLimits([
    ipRule(request, 'unsubscribe', 30, 15 * 60, 'Too many requests. Please try again shortly.'),
  ])
  if (limited) return limited

  const url = new URL(request.url)
  const email = verifyUnsubscribeToken(url.searchParams.get('e'), url.searchParams.get('t'))
  if (!email) {
    return NextResponse.json({ error: 'This unsubscribe link is invalid.' }, { status: 400, headers: NO_STORE })
  }

  const oneClick = (request.headers.get('content-type') ?? '').includes('application/x-www-form-urlencoded')
  const { error } = await suppressMarketing(email, {
    source: oneClick ? 'list_unsubscribe' : 'unsubscribe_page',
  })
  if (error) {
    console.error('[unsubscribe] failed:', error)
    return NextResponse.json({ error: "We couldn't unsubscribe you. Please try again." }, { status: 500, headers: NO_STORE })
  }
  return NextResponse.json({ ok: true }, { headers: NO_STORE })
}
