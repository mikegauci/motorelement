import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import { enforceRateLimits, ipRule, isSameOriginRequest } from '@/lib/api/rateLimit'
import { readJsonBody } from '@/lib/api/imageInput'
import { getServiceClient } from '@/lib/supabase/storage'
import { getProductBySlug } from '@/lib/supabase/queries/products'
import { HELP_TOPICS, isHelpTopic } from '@/lib/shop/productHelp'
import { siteUrl } from '@/lib/email/layout'
import { sendContactMessage, type ContactMessage } from '@/lib/contact/sendContactMessage'

export const runtime = 'nodejs'

const MAX_MESSAGE_LENGTH = 5000
const PRODUCT_VISITOR_NAME = 'Product page visitor'
const MAX_BODY_BYTES = 16 * 1024
const EMAIL_PATTERN = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/

type ContactBody = {
  name?: unknown
  email?: unknown
  orderNumber?: unknown
  subject?: unknown
  message?: unknown
  website?: unknown
  productSlug?: unknown
  topic?: unknown
}

function clean(value: unknown, max: number, multiline = false): string {
  if (typeof value !== 'string') return ''
  const normalized = multiline
    ? value.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ')
    : value.replace(/\s+/g, ' ')
  return normalized.trim().slice(0, max)
}

function hashIp(request: Request): string | null {
  const salt = process.env.IP_HASH_SALT
  if (!salt) return null
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || request.headers.get('x-real-ip')?.trim()
  if (!ip) return null
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex')
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const limited = await enforceRateLimits([
    ipRule(request, 'contact', 5, 15 * 60, 'Too many messages. Please wait a few minutes and try again.'),
    ipRule(request, 'contact-daily', 20, 24 * 60 * 60, 'Too many messages today. Please email us directly instead.'),
  ])
  if (limited) return limited

  const parsed = await readJsonBody<ContactBody>(request, MAX_BODY_BYTES)
  if (parsed.response) return parsed.response
  const body = parsed.data ?? {}

  if (typeof body.website === 'string' && body.website.trim()) {
    return NextResponse.json({ ok: true })
  }

  const productSlug = clean(body.productSlug, 120)
  const contact: ContactMessage = {
    name: clean(body.name, 120) || (productSlug ? PRODUCT_VISITOR_NAME : ''),
    email: clean(body.email, 254).toLowerCase(),
    orderNumber: clean(body.orderNumber, 64) || null,
    subject: clean(body.subject, 160) || null,
    message: clean(body.message, MAX_MESSAGE_LENGTH, true),
  }

  const fieldErrors: Record<string, string> = {}
  if (!contact.name) fieldErrors.name = 'Please enter your name.'
  if (!EMAIL_PATTERN.test(contact.email)) fieldErrors.email = 'Please enter a valid email address.'
  if (contact.message.length < 10) fieldErrors.message = 'Please write a little more (at least 10 characters).'
  if (Object.keys(fieldErrors).length > 0) {
    return NextResponse.json({ error: 'Please check the highlighted fields.', fieldErrors }, { status: 400 })
  }

  if (productSlug) {
    const { data: product } = await getProductBySlug(productSlug)
    if (product) {
      const topic = isHelpTopic(body.topic) ? ` (${HELP_TOPICS[body.topic]})` : ''
      const source = `\n\nSent from: ${siteUrl()}/product/${product.slug}`
      contact.subject = `Question about ${product.name}${topic}`.slice(0, 160)
      contact.message = contact.message.slice(0, MAX_MESSAGE_LENGTH - source.length) + source
    }
  }

  const supabase = getServiceClient()
  let messageId: string | null = null
  if (supabase) {
    const { data, error } = await supabase
      .from('contact_messages')
      .insert({
        name: contact.name,
        email: contact.email,
        order_number: contact.orderNumber,
        subject: contact.subject,
        message: contact.message,
        ip_hash: hashIp(request),
        user_agent: request.headers.get('user-agent')?.slice(0, 300) ?? null,
      })
      .select('id')
      .single()
    if (error) {
      console.error('[contact] insert failed:', error.message)
    } else {
      messageId = data.id
    }
  }

  let emailed = false
  try {
    await sendContactMessage(contact, messageId)
    emailed = true
  } catch (err) {
    console.error('[contact] email failed:', err instanceof Error ? err.message : err)
  }

  if (supabase && messageId) {
    const { error } = await supabase
      .from('contact_messages')
      .update({ email_status: emailed ? 'sent' : 'failed' })
      .eq('id', messageId)
    if (error) console.error('[contact] status update failed:', error.message)
  }

  if (!emailed && !messageId) {
    return NextResponse.json(
      { error: 'We couldn\'t send your message right now. Please email us directly.' },
      { status: 502 },
    )
  }

  return NextResponse.json({ ok: true })
}
