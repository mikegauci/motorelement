import { NextResponse } from 'next/server'
import { enforceRateLimits, ipRule } from '@/lib/api/rateLimit'
import { getSavedDesignForProduct } from '@/lib/marketing/savedDesigns'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'private, no-store' }

export async function GET(request: Request, { params }: { params: { token: string } }) {
  const limited = await enforceRateLimits([
    ipRule(request, 'saved-design-read', 30, 10 * 60, 'Too many requests. Please wait a moment.'),
  ])
  if (limited) return limited

  const slug = new URL(request.url).searchParams.get('slug') ?? ''
  const design = await getSavedDesignForProduct(params.token, slug)
  if (design === 'expired') {
    return NextResponse.json({ error: 'expired' }, { status: 410, headers: NO_STORE })
  }
  if (!design) {
    return NextResponse.json({ error: 'not_found' }, { status: 404, headers: NO_STORE })
  }
  return NextResponse.json(design, { headers: NO_STORE })
}
