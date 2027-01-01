import { enforceRateLimits, ipRule } from '@/lib/api/rateLimit'
import {
  checkImageBuffer,
  checkImageDataUrl,
  imageError,
  isTrustedImageUrl,
  readBodyWithLimit,
  readJsonBody,
} from '@/lib/api/imageInput'
import { makeCutout, requestForegroundMasks } from '@/lib/image/cutout'
import { findGenerationSource, saveGenerationCutout } from '@/lib/customizer/generationCutout'
import { captureServerError } from '@/lib/observability/server'

const MAX_IMAGE_BYTES = 15 * 1024 * 1024
const MAX_BODY_BYTES = 21 * 1024 * 1024
const PROCESSABLE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const

export const maxDuration = 60

export async function POST(request: Request) {
  const limited = await enforceRateLimits([
    ipRule(request, 'approve-transparent', 40, 10 * 60),
  ])
  if (limited) return limited

  let buffer: Buffer
  let masksPromise: ReturnType<typeof requestForegroundMasks> | null = null
  let mode = 'default'
  let circleInsetPx = 0
  try {
    const parsed = await readJsonBody(request, MAX_BODY_BYTES)
    if (parsed.response) return parsed.response
    const body = parsed.data
    const generation = await findGenerationSource(body?.generationId)
    const imageUrl = generation?.imageUrl ?? body?.imageUrl
    const imageBase64 = generation ? null : body?.imageBase64
    if (typeof body?.mode === 'string' && body.mode.trim()) {
      mode = body.mode.trim()
    }
    if (typeof body?.circleInsetPx === 'number' && Number.isFinite(body.circleInsetPx)) {
      circleInsetPx = Math.min(200, Math.max(0, Math.round(body.circleInsetPx)))
    }

    if (imageBase64 && typeof imageBase64 === 'string') {
      const check = checkImageDataUrl(imageBase64, MAX_IMAGE_BYTES, PROCESSABLE_MIME_TYPES)
      if (!check.ok) return imageError(check, 'imageBase64')
      buffer = check.buffer
      if (mode === 'default') masksPromise = requestForegroundMasks({ buffer: check.buffer, mime: check.mime })
    } else if (imageUrl && typeof imageUrl === 'string') {
      if (!isTrustedImageUrl(imageUrl)) {
        return Response.json(
          { error: 'imageUrl must point to fal.ai or Motor Element storage', code: 'UNTRUSTED_IMAGE_HOST' },
          { status: 400 }
        )
      }
      if (mode === 'default') masksPromise = requestForegroundMasks({ imageUrl })
      const res = await fetch(imageUrl, { redirect: 'error', signal: AbortSignal.timeout(20000) })
      if (!res.ok) {
        return Response.json(
          { error: `Failed to fetch image: ${res.status}` },
          { status: 502 }
        )
      }
      const fetched = await readBodyWithLimit(res, MAX_IMAGE_BYTES)
      if (!fetched) {
        return Response.json({ error: 'Image too large (max 15 MB)', code: 'PAYLOAD_TOO_LARGE' }, { status: 413 })
      }
      const check = checkImageBuffer(fetched, MAX_IMAGE_BYTES, PROCESSABLE_MIME_TYPES)
      if (!check.ok) return imageError(check, 'imageUrl')
      buffer = check.buffer
    } else {
      return Response.json(
        { error: 'Provide imageUrl (https) or imageBase64 (data URL)' },
        { status: 400 }
      )
    }

    const png = await makeCutout(buffer, { mode, circleInsetPx, masksPromise })
    if (generation && mode === 'default') {
      try {
        await saveGenerationCutout(generation, png)
      } catch (err) {
        await captureServerError(err, 'generate', { step: 'save_cutout' })
      }
    }

    return new Response(new Uint8Array(png), {
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'no-store',
      },
    })
  } catch {
    return Response.json({ error: 'Image processing failed. Please try again.' }, { status: 500 })
  }
}
