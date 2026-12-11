import { createHmac, timingSafeEqual } from 'node:crypto'
import { siteUrl } from '@/lib/email/layout'

function secret() {
  return process.env.MARKETING_UNSUBSCRIBE_SECRET?.trim() || null
}

export function hasUnsubscribeSecret() {
  return !!secret()
}

function sign(email: string, key: string) {
  return createHmac('sha256', key).update(`unsubscribe:${email}`).digest('base64url')
}

function encodeEmail(email: string) {
  return Buffer.from(email, 'utf8').toString('base64url')
}

function unsubscribeParams(email: string) {
  const key = secret()
  if (!key) throw new Error('MARKETING_UNSUBSCRIBE_SECRET is not set')
  const normalized = email.trim().toLowerCase()
  return new URLSearchParams({ e: encodeEmail(normalized), t: sign(normalized, key) }).toString()
}

export function unsubscribePageUrl(email: string) {
  return `${siteUrl()}/unsubscribe?${unsubscribeParams(email)}`
}

function oneClickUnsubscribeUrl(email: string) {
  return `${siteUrl()}/api/unsubscribe?${unsubscribeParams(email)}`
}

export function verifyUnsubscribeToken(encoded: unknown, token: unknown): string | null {
  const key = secret()
  if (!key || typeof encoded !== 'string' || typeof token !== 'string') return null
  if (encoded.length > 400 || token.length > 100) return null
  let email: string
  try {
    email = Buffer.from(encoded, 'base64url').toString('utf8').trim().toLowerCase()
  } catch {
    return null
  }
  if (!email.includes('@') || email.length > 254) return null
  const expected = Buffer.from(sign(email, key))
  const given = Buffer.from(token)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  return email
}

export function listUnsubscribeHeaders(email: string, mailto: string) {
  return {
    'List-Unsubscribe': `<${oneClickUnsubscribeUrl(email)}>, <mailto:${mailto}?subject=unsubscribe>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  }
}
