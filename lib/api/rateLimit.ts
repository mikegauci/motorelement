import { getServiceClient } from '@/lib/supabase/storage'

type RateLimitRule = {
  key: string
  limit: number
  windowSec: number
  message?: string
  code?: string
}

type RateLimitResult = {
  ok: boolean
  retryAfterSec: number
}

type Bucket = { count: number; resetAt: number }

const memoryBuckets = new Map<string, Bucket>()

function memoryHit(key: string, limit: number, windowSec: number): RateLimitResult {
  const now = Date.now()
  const existing = memoryBuckets.get(key)
  if (!existing || existing.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowSec * 1000 })
    return { ok: true, retryAfterSec: windowSec }
  }
  existing.count += 1
  return {
    ok: existing.count <= limit,
    retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  }
}

async function hit(rule: RateLimitRule): Promise<RateLimitResult> {
  const supabase = getServiceClient()
  if (supabase) {
    const { data, error } = await supabase.rpc('rate_limit_hit', {
      p_key: rule.key,
      p_limit: rule.limit,
      p_window_seconds: rule.windowSec,
    })
    const row = Array.isArray(data) ? data[0] : data
    if (!error && row) {
      return {
        ok: Boolean(row.allowed),
        retryAfterSec: Number(row.retry_after_seconds) || rule.windowSec,
      }
    }
    console.error('[rate-limit] durable limiter unavailable, using memory:', error?.message)
  }
  return memoryHit(rule.key, rule.limit, rule.windowSec)
}

export async function enforceRateLimits(rules: RateLimitRule[]): Promise<Response | null> {
  const results = await Promise.all(rules.map(hit))
  const blockedIndex = results.findIndex((r) => !r.ok)
  if (blockedIndex === -1) return null
  const rule = rules[blockedIndex]
  const retryAfterSec = results[blockedIndex].retryAfterSec
  return Response.json(
    {
      error: rule.message ?? 'Too many requests. Please wait a moment and try again.',
      code: rule.code ?? 'RATE_LIMITED',
      retryAfterSec,
    },
    { status: 429, headers: { 'Retry-After': String(retryAfterSec) } },
  )
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown'
}

export function ipRule(
  request: Request,
  scope: string,
  limit: number,
  windowSec: number,
  message?: string,
): RateLimitRule {
  return { key: `${scope}:ip:${clientIp(request)}`, limit, windowSec, message }
}

export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return false
  try {
    const originHost = new URL(origin).host
    const requestHost = new URL(request.url).host
    if (originHost === requestHost) return true
    const site = process.env.NEXT_PUBLIC_SITE_URL
    if (site) {
      return new URL(site).host === originHost
    }
    return false
  } catch {
    return false
  }
}
