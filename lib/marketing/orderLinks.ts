import { createHmac, timingSafeEqual } from 'node:crypto'
import { siteUrl } from '@/lib/email/layout'
import { SHARE_PAGE_PATH } from '@/lib/sharedDesigns/path'

const LINK_DAYS = 60
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

type OrderLink = 'review' | 'share'

function secret() {
  return process.env.MARKETING_UNSUBSCRIBE_SECRET?.trim() || null
}

function sign(kind: OrderLink, payload: string, key: string) {
  return createHmac('sha256', key).update(`${kind}:${payload}`).digest('base64url')
}

function createToken(kind: OrderLink, orderId: string, now = Date.now()) {
  const key = secret()
  if (!key) throw new Error('MARKETING_UNSUBSCRIBE_SECRET is not set')
  const expires = Math.floor(now / 1000) + LINK_DAYS * 24 * 60 * 60
  const payload = `${orderId}.${expires.toString(36)}`
  return `${payload}.${sign(kind, payload, key)}`
}

export function reviewPageUrl(orderId: string) {
  return `${siteUrl()}/review?t=${encodeURIComponent(createToken('review', orderId))}`
}

export function sharePageUrl(orderId: string) {
  return `${siteUrl()}${SHARE_PAGE_PATH}?t=${encodeURIComponent(createToken('share', orderId))}`
}

function verifyToken(kind: OrderLink, token: unknown): { orderId: string } | null {
  const key = secret()
  if (!key || typeof token !== 'string' || token.length > 200) return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [orderId, expiresRaw, signature] = parts
  if (!UUID_PATTERN.test(orderId)) return null
  const expires = parseInt(expiresRaw, 36)
  if (!Number.isFinite(expires) || expires * 1000 < Date.now()) return null
  const expected = Buffer.from(sign(kind, `${orderId}.${expiresRaw}`, key))
  const given = Buffer.from(signature)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  return { orderId }
}

export const verifyReviewToken = (token: unknown) => verifyToken('review', token)
export const verifyShareToken = (token: unknown) => verifyToken('share', token)
