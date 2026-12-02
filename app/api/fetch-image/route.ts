import { NextRequest, NextResponse } from 'next/server'
import { enforceRateLimits, ipRule } from '@/lib/api/rateLimit'
import { checkImageBuffer, readBodyWithLimit } from '@/lib/api/imageInput'
import { fetchPublicUrl, UnsafeUrlError } from '@/lib/api/safeFetch'

export const runtime = 'nodejs'

const MAX_BYTES = 15 * 1024 * 1024

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get('url')?.trim()
  if (!url) {
    return NextResponse.json({ error: 'Missing url' }, { status: 400 })
  }
  if (!/^https:\/\//i.test(url) || url.length > 2048) {
    return NextResponse.json({ error: 'Only https:// URLs are allowed' }, { status: 400 })
  }

  const limited = await enforceRateLimits([
    ipRule(req, 'fetch-image', 30, 10 * 60, 'Too many image links. Please wait a few minutes and try again.'),
  ])
  if (limited) return limited

  try {
    const upstream = await fetchPublicUrl(url, {
      headers: { Accept: 'image/*' },
      signal: AbortSignal.timeout(20000),
    })
    if (!upstream.ok) {
      return NextResponse.json(
        { error: `Failed to fetch image (${upstream.status})` },
        { status: 502 },
      )
    }

    const contentType = upstream.headers.get('content-type') || ''
    if (!contentType.startsWith('image/')) {
      return NextResponse.json({ error: 'URL did not return an image' }, { status: 400 })
    }

    const buffer = await readBodyWithLimit(upstream, MAX_BYTES)
    if (!buffer) {
      return NextResponse.json({ error: 'Image too large (max 15 MB)' }, { status: 413 })
    }
    const check = checkImageBuffer(buffer, MAX_BYTES)
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: check.status })
    }

    return new NextResponse(new Uint8Array(check.buffer), {
      status: 200,
      headers: {
        'Content-Type': check.mime,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (err) {
    if (err instanceof UnsafeUrlError) {
      return NextResponse.json({ error: err.message }, { status: 400 })
    }
    return NextResponse.json({ error: 'Failed to fetch image' }, { status: 502 })
  }
}
