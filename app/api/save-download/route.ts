import { persistPrivateDownload } from '@/lib/downloads/privateDownloads'
import { enforceRateLimits, ipRule } from '@/lib/api/rateLimit'
import { checkImageBuffer, imageError, rejectLargeBody } from '@/lib/api/imageInput'

export const runtime = 'nodejs'

const MAX_BYTES = 52 * 1024 * 1024
const DOWNLOAD_MIME_TYPES = ['image/png'] as const

export async function POST(request: Request) {
  const tooLarge = rejectLargeBody(request, MAX_BYTES + 1024 * 1024)
  if (tooLarge) return tooLarge

  const limited = await enforceRateLimits([
    ipRule(request, 'save-download', 20, 10 * 60, 'Too many saves. Please wait a few minutes and try again.'),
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
    const check = checkImageBuffer(Buffer.from(await file.arrayBuffer()), MAX_BYTES, DOWNLOAD_MIME_TYPES)
    if (!check.ok) return imageError(check, 'file')

    const ref = await persistPrivateDownload(check.buffer)
    if (!ref) {
      return Response.json(
        { error: 'Supabase not configured (set SUPABASE_SECRET_KEY and NEXT_PUBLIC_SUPABASE_URL)' },
        { status: 503 }
      )
    }
    return Response.json({ ref })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[save-download]', message)
    return Response.json({ error: 'Could not save download file' }, { status: 500 })
  }
}
