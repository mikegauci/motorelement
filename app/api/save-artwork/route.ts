import { persistArtworkPngBuffer } from '@/lib/customizer/persistArtworkToSupabase'
import { enforceRateLimits, ipRule } from '@/lib/api/rateLimit'
import { checkImageBuffer, imageError, rejectLargeBody } from '@/lib/api/imageInput'

export const runtime = 'nodejs'

const MAX_BYTES = 52 * 1024 * 1024
const MAX_METADATA_LENGTH = 8 * 1024
const ARTWORK_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const

export async function POST(request: Request) {
  const tooLarge = rejectLargeBody(request, MAX_BYTES + 1024 * 1024)
  if (tooLarge) return tooLarge

  const limited = await enforceRateLimits([
    ipRule(request, 'save-artwork', 40, 10 * 60, 'Too many saves. Please wait a few minutes and try again.'),
  ])
  if (limited) return limited

  try {
    const formData = await request.formData()
    const file = formData.get('file')
    if (!file || typeof file === 'string') {
      return Response.json({ error: 'Missing PNG file' }, { status: 400 })
    }

    if (file.size > MAX_BYTES) {
      return Response.json({ error: 'File too large (max 52 MB)', code: 'PAYLOAD_TOO_LARGE' }, { status: 413 })
    }
    const check = checkImageBuffer(Buffer.from(await file.arrayBuffer()), MAX_BYTES, ARTWORK_MIME_TYPES)
    if (!check.ok) return imageError(check, 'file')

    const metadataRaw = formData.get('metadata')
    let metadata: Record<string, unknown> = {}
    if (typeof metadataRaw === 'string' && metadataRaw.length > MAX_METADATA_LENGTH) {
      return Response.json({ error: 'metadata too large' }, { status: 413 })
    }
    if (typeof metadataRaw === 'string' && metadataRaw.trim()) {
      try {
        const parsed = JSON.parse(metadataRaw) as unknown
        metadata =
          parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : {}
      } catch {
        metadata = {}
      }
    }

    const result = await persistArtworkPngBuffer({
      buffer: check.buffer,
      contentType: check.mime,
      metadata,
    })
    if (!result) {
      return Response.json(
        { error: 'Supabase not configured (set SUPABASE_SECRET_KEY and NEXT_PUBLIC_SUPABASE_URL)' },
        { status: 503 }
      )
    }

    return Response.json(result)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[save-artwork]', message)
    return Response.json({ error: message }, { status: 500 })
  }
}
