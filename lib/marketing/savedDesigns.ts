import { reserve } from '@/lib/api/budget'
import { ARTWORK, artworkUrl, artworkObject } from "@/lib/downloads/artwork";
import { storefrontSlug } from '@/lib/shop/productSlugs'
import { randomBytes, randomUUID } from 'node:crypto'
import {
  datedPath,
  requireServiceClient,
  uploadToStorage,
} from '@/lib/supabase/storage'
import { checkImageBuffer, isTrustedImageUrl, readBodyWithLimit } from '@/lib/api/imageInput'
import { getProductBySlug } from '@/lib/supabase/queries/products'
import type { Json } from '@/types/supabase'
import { customerIdForEmail, normalizeEmail } from './suppression'
import { renderSavedDesignForRow, scheduleSavedDesignReminder } from './queue'
import { sendMarketingEmail } from './sendMarketingEmail'

const SAVED_DESIGN_DAYS = 30
const SAVED_DESIGN_BUCKET = ARTWORK
const SAVED_DESIGN_FOLDER = 'designs'
const MAX_REMOTE_COPIES = 16
const MAX_REMOTE_IMAGE_BYTES = 15 * 1024 * 1024
const MAX_REVISIONS = 12
const MAX_DEPTH = 6

export class SavedDesignError extends Error {}

function ownStoragePrefix() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL
  return base ? `${base.replace(/\/$/, '')}/storage/v1/object/public/` : null
}

function isOwnStorageUrl(value: unknown): value is string {
  const prefix = ownStoragePrefix()
  if (typeof value !== 'string' || !prefix || !value.startsWith(prefix)) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.pathname.includes('..')
  } catch {
    return false
  }
}

function isSitePath(value: string) {
  return /^\/[A-Za-z0-9/_\-.%]+$/.test(value) && !value.startsWith('//') && !value.includes('..')
}

function looksLikeUrl(value: string) {
  return /^(data:|https?:\/\/)/i.test(value) && !/\s/.test(value)
}

async function copyRemoteImage(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20_000) })
    if (!res.ok) return null
    const buffer = await readBodyWithLimit(res, MAX_REMOTE_IMAGE_BYTES)
    if (!buffer) return null
    const check = checkImageBuffer(buffer, MAX_REMOTE_IMAGE_BYTES)
    if (!check.ok) return null
    const ext = check.mime === 'image/jpeg' ? 'jpg' : check.mime.replace('image/', '')
    const path = datedPath(SAVED_DESIGN_FOLDER, `${randomUUID()}.${ext}`)
    if (await reserve('upload')) return null
    await uploadToStorage(requireServiceClient(), SAVED_DESIGN_BUCKET, path, check.buffer, check.mime)
    return artworkUrl(path)
  } catch (err) {
    console.error('[saved-design] copy failed', err instanceof Error ? err.message : err)
    return null
  }
}

async function persistUrls(snapshot: unknown): Promise<unknown> {
  const copies = new Map<string, Promise<string | null>>()

  async function resolveString(value: string): Promise<string | null> {
    if (!looksLikeUrl(value)) return value
    if (value.startsWith('data:')) return null
    const asset = artworkObject(value)
    if (asset?.path.startsWith("designs/")) return artworkUrl(asset.path)
    if (isOwnStorageUrl(value as unknown)) return value
    if (!isTrustedImageUrl(value)) return null
    if (!copies.has(value)) {
      if (copies.size >= MAX_REMOTE_COPIES) return null
      copies.set(value, copyRemoteImage(value))
    }
    return copies.get(value)!
  }

  async function walk(value: unknown, depth: number): Promise<unknown> {
    if (depth > MAX_DEPTH) return null
    if (typeof value === 'string') return isSitePath(value) ? value : resolveString(value)
    if (Array.isArray(value)) return Promise.all(value.map((item) => walk(item, depth + 1)))
    if (value && typeof value === 'object') {
      const entries = await Promise.all(
        Object.entries(value).map(async ([key, item]) => [key, await walk(item, depth + 1)] as const)
      )
      return Object.fromEntries(entries)
    }
    return value
  }

  return walk(snapshot, 0)
}

function trimRevisions(snapshot: Record<string, unknown>) {
  if (!Array.isArray(snapshot.revisions)) return
  const revisions = snapshot.revisions.filter(
    (rev): rev is { url: string } =>
      !!rev && typeof rev === 'object' && typeof (rev as { url?: unknown }).url === 'string'
  )
  const kept = revisions.slice(-MAX_REVISIONS)
  const dropped = revisions.length - kept.length
  snapshot.revisions = kept
  if (typeof snapshot.viewIndex === 'number') {
    snapshot.viewIndex = Math.max(0, Math.min(kept.length - 1, snapshot.viewIndex - dropped))
  }
}

function sanitizeSnapshotShape(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new SavedDesignError('Design data is missing')
  }
  const snapshot = { ...(raw as Record<string, unknown>) }
  delete snapshot.carImagePreview
  delete snapshot.customBackgroundImagePreview
  delete snapshot.customBackgroundImageDataUrl
  delete snapshot.tweakNotes
  return snapshot
}

async function persistSnapshot(raw: unknown) {
  const snapshot = (await persistUrls(sanitizeSnapshotShape(raw))) as Record<string, unknown>
  trimRevisions(snapshot)
  if (snapshot.secondCar && typeof snapshot.secondCar === 'object') {
    trimRevisions(snapshot.secondCar as Record<string, unknown>)
  }
  const hasArtwork = Array.isArray(snapshot.revisions) && snapshot.revisions.length > 0
  const designer = snapshot.illustrationMode === 'designer'
  if (!hasArtwork && !designer) throw new SavedDesignError('Generate your illustration first')
  return snapshot
}

export async function saveDesignAndEmail(input: {
  email: string
  productSlug: string
  colorTitle: string | null
  sizeTitle: string | null
  snapshot: unknown
  mockupUrl: string | null
  ipHash: string | null
}): Promise<{ status: 'sent' | 'failed'; error?: string }> {
  const email = normalizeEmail(input.email)
  const { data: product } = await getProductBySlug(input.productSlug)
  if (!product) throw new SavedDesignError('Unknown product')

  const snapshot = await persistSnapshot(input.snapshot)
  const token = randomBytes(24).toString('base64url')
  const expiresAt = new Date(Date.now() + SAVED_DESIGN_DAYS * 24 * 60 * 60 * 1000)
  const customerId = await customerIdForEmail(email)
  const supabase = requireServiceClient()

  const { data: design, error } = await supabase
    .from('saved_designs')
    .insert({
      token,
      email,
      customer_id: customerId,
      product_id: product.id,
      product_slug: product.slug,
      color_title: input.colorTitle?.slice(0, 80) ?? null,
      size_title: input.sizeTitle?.slice(0, 40) ?? null,
      snapshot: snapshot as Json,
      mockup_url: isOwnStorageUrl(input.mockupUrl) ? input.mockupUrl : null,
      expires_at: expiresAt.toISOString(),
      ip_hash: input.ipHash,
    })
    .select('id, token, product_id, product_slug, mockup_url, expires_at')
    .single()
  if (error || !design) throw new Error(`save design: ${error?.message ?? 'no row'}`)

  const { data: ledger, error: ledgerError } = await supabase
    .from('marketing_emails')
    .insert({
      flow: 'saved_design',
      step: 1,
      email,
      saved_design_id: design.id,
      status: 'sending',
      attempts: 1,
      send_after: new Date().toISOString(),
    })
    .select('id')
    .single()
  if (ledgerError || !ledger) throw new Error(`saved design ledger: ${ledgerError?.message ?? 'no row'}`)

  const rendered = await renderSavedDesignForRow(design, 1, email, null)
  const { id, error: sendError } = await sendMarketingEmail({
    to: email,
    ...rendered,
    idempotencyKey: `marketing-email/${ledger.id}`,
  })
  const now = new Date().toISOString()
  await supabase
    .from('marketing_emails')
    .update(
      sendError
        ? { status: 'failed', error: sendError.slice(0, 2000), attempts: 3, updated_at: now }
        : { status: 'sent', resend_id: id, sent_at: now, updated_at: now }
    )
    .eq('id', ledger.id)

  try {
    await scheduleSavedDesignReminder(design.id, email)
  } catch (err) {
    console.error('[saved-design] reminder schedule failed', err instanceof Error ? err.message : err)
  }

  return sendError ? { status: 'failed', error: sendError } : { status: 'sent' }
}

interface RestorableDesign {
  token: string
  snapshot: Record<string, unknown>
  colorTitle: string | null
  sizeTitle: string | null
}

export async function getSavedDesignForProduct(
  token: string,
  productSlug: string
): Promise<RestorableDesign | 'expired' | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null
  const supabase = requireServiceClient()
  const { data, error } = await supabase
    .from('saved_designs')
    .select('token, product_slug, snapshot, color_title, size_title, expires_at')
    .eq('token', token)
    .maybeSingle()
  if (error) {
    console.error('[saved-design] lookup failed', error.message)
    return null
  }
  if (!data || storefrontSlug(data.product_slug) !== storefrontSlug(productSlug)) return null
  if (new Date(data.expires_at).getTime() < Date.now()) return 'expired'
  return {
    token: data.token,
    snapshot: data.snapshot as Record<string, unknown>,
    colorTitle: data.color_title,
    sizeTitle: data.size_title,
  }
}
