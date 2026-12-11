import { fal } from '@fal-ai/client'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { cookies } from 'next/headers'
import { getSessionUser } from '@/lib/auth/admin'
import { isAdminUser } from '@/lib/auth/roles'
import { enforceRateLimits, ipRule } from '@/lib/api/rateLimit'
import {
  checkImageDataUrl,
  imageError,
  isTrustedImageUrl,
  readJsonBody,
} from '@/lib/api/imageInput'
import { uploadImageBuffer } from '@/lib/api/fal'
import {
  persistFalImageToSupabase,
  type PersistFalKind,
} from '@/lib/customizer/persistGeneratedToSupabase'
import {
  finishGenerationJob,
  recordGenerationJob,
  type GenerationKind,
} from '@/lib/generation/jobs'
import { captureServerError, withErrorCapture } from '@/lib/observability/server'

type VehiclePayload = {
  customerNotes?: string
}

function getFalQueueId(queued: unknown): string | undefined {
  const q = queued as { request_id?: string; requestId?: string }
  return q?.request_id ?? q?.requestId
}

const FAL_MODEL = 'openai/gpt-image-2/edit'
const IMAGE_BACKGROUNDS = 'fal-ai/nano-banana-2/edit'
const TEXT_BACKGROUNDS = 'fal-ai/nano-banana-2'
const MODEL_TWEAK = 'fal-ai/gemini-3-pro-image-preview/edit'

const ALLOWED_ENDPOINTS = new Set([FAL_MODEL, IMAGE_BACKGROUNDS, TEXT_BACKGROUNDS, MODEL_TWEAK])

const STYLE_REFERENCE_ROOT = path.join(process.cwd(), 'public', 'style-reference')
const STYLE_REFERENCE_PATH = path.join(STYLE_REFERENCE_ROOT, 'style-reference.png')

const MAX_BODY_BYTES = 25 * 1024 * 1024
const MAX_IMAGE_BYTES = 10 * 1024 * 1024
const MAX_TEXT_LENGTH = 2000

const SESSION_COOKIE = 'me_gen_sid'
const SESSION_QUOTA = 25
const DAY_SEC = 24 * 60 * 60

async function uploadStyleReference() {
  const buffer = await readFile(STYLE_REFERENCE_PATH)
  return uploadImageBuffer(buffer, getMimeTypeForFile(STYLE_REFERENCE_PATH))
}

function getCustomerNotesValue({ customerNotes }: VehiclePayload) {
  return typeof customerNotes === 'string' ? customerNotes.trim() : ''
}

function buildFullPrompt(vehicle: VehiclePayload) {
  const notes = getCustomerNotesValue(vehicle)
  return `Transform the car in Image 1 into a cartoon vector 
illustration that matches the EXACT style of the 
vehicle in Image 2.

Image 2 is a STYLE REFERENCE ONLY — do not copy 
any shapes, wheels, proportions, or details from it.

CRITICAL — ANGLE & COMPOSITION:
- Maintain the EXACT angle from Image 1
- Keep the exact same camera height and perspective
- Do not rotate, mirror, or recompose the car

CRITICAL — WHEELS:
- If the wheels are clearly visible in Image 1, copy the exact wheel design from Image 1 precisely
- Do not substitute or simplify them
- If no wheels are visible in Image 1, 
  do not add or invent one under any circumstances

CRITICAL — NUMBER PLATE:
- If a number plate is clearly visible in Image 1, 
  reproduce it exactly — same text, format, colors, if you cannot tell where it is from, leave it empty and do not hallucinate
- If no number plate is visible in Image 1, 
  do not add or invent one under any circumstances

CRITICAL — NO HALLUCINATIONS:
- Only render details explicitly visible in Image 1
- If unsure whether a detail exists, leave it out

GLASS — preserve exactly:
- All side windows: very dark tinted, near black
- One white highlight streak per window only

CRITICAL — CUSTOMER NOTES:
- If Customer Notes are provided in the next line, apply them
- Customer Notes: - ${notes}
- If Customer Notes are blank, ignore this section

The output must match Image 2 in style only:
- Bold thick black outlines around all panels
- Body panels: use zoned flat colour —  3 to 4 distinct tones of the same base colour.
- For black body panels make sure to keep very dark black tones.
- Preserve ALL colour accent details on body panels and trim pieces
  (coloured mirror caps, accent strips, contrasting trim — match exactly)
- Preserve ALL rear-mounted appendages exactly as visible
  (spoilers, wings, diffusers, lip extensions — do not omit or flatten)

ALL other details from Image 1 only.
White background, flat black shadow beneath.
No photorealism, no background, no road`
}

function buildBackgroundPrompt(backgroundValue: string) {
  const value = typeof backgroundValue === 'string' ? backgroundValue.trim() : ''
  return `BACKGROUND DETAILS:
  - Location/Theme: ${value}

---

Transform the scene in the provided image into a premium graphic
illustration cropped into a perfect circle.

STYLE:
- Bold colour fills — match the colour tones from the provided image faithfully
- Refined, detailed shapes — NOT cartoonish or childish
- Hard edges with strong colour contrast
- Premium graphic illustration style (poster or screen-print quality)
- Clean line work for definition
- No dark overlays, no moody filters — stay true to the original image's lighting and colour balance
- No photorealism, but richer detail than a basic cartoon
- Perfect circular crop with clean edges

CRITICAL — COMPOSITION:
- Fill the entire circle with the illustrated scene
- Keep the most iconic elements of the scene prominent
- Use layered depth with foreground and background elements
- Sky, ground, and key landmarks all visible

CRITICAL — COLOUR LIMIT:
- Use a maximum of 5 colours in the final artwork for a clean print-ready result
- If the user explicitly asks for more or less colours in BACKGROUND DETAILS, follow their request
- Prefer tonal variations/shading within the same base colours instead of introducing new colours

CRITICAL — NO VEHICLES:
- Do NOT include any cars, motorcycles, or vehicles unless the user explicitly requests one in BACKGROUND DETAILS
- This background will be used behind a separate vehicle illustration

CRITICAL — NO HALLUCINATIONS:
- Only illustrate elements visible in the provided image
- Do not add elements not present in the scene

Output: High resolution circular graphic illustration,
transparent or white background outside the circle.`
}

function buildNanoBananaBackgroundPrompt(backgroundValue: string) {
  const value = typeof backgroundValue === 'string' ? backgroundValue.trim() : ''
  return `
BACKGROUND DETAILS:
  - Location/Theme: ${value}

Create a polished graphic illustration cropped into a perfect circle.

STYLE:
  - Bold colour fills with subtle shading and depth
  - Refined, detailed shapes — NOT cartoonish or childish
  - Hard edges with strong colour contrast
  - Premium graphic illustration style (poster or screen-print quality)
  - Add line work and subtle texture for depth
  - Use a cohesive, sophisticated colour palette — avoid flat primary colours
  - image.png high-end graphic tee or art print, not a children's book
  - No photorealism, but richer detail than a basic cartoon

COLOUR LIMIT:
  - Use a maximum of 5 colours in the final artwork for a clean print-ready result
  - If the user explicitly asks for more colours in BACKGROUND DETAILS, follow their request
  - Prefer tonal variations/shading within the same base colours instead of introducing new colours

COMPOSITION:
  - The entire scene must fit inside a perfect circular frame
  - Fill the circle edge-to-edge with the composition
  - Use layered depth with foreground and background elements
  - Clear separation between foreground, midground, and background

NO VEHICLES:
  - Do NOT include any cars, motorcycles, or vehicles unless the user explicitly requests one in BACKGROUND DETAILS
  - This background will be used behind a separate vehicle illustration

ACCURACY:
  - Unless specified in the BACKGROUND DETAILS, do not add fictional buildings, objects, or extra elements

OUTPUT:
  - High-resolution graphic illustration
  - Perfect circular crop
  - Clean edge around the circle
  - Background outside the circle to be solid white`
}

function buildBackgroundTweakPrompt(tweakNotes: string) {
  const notes = typeof tweakNotes === 'string' ? tweakNotes.trim() : ''
  return `Edit this background illustration based on these instructions:
${notes}

Keep the existing composition, style, and circular crop intact.
Only apply the requested changes.`
}

function resolvePersistKind({
  mode,
  endpointId,
}: {
  mode?: unknown
  endpointId?: unknown
}): PersistFalKind {
  if (mode === 'background') return 'background'
  if (mode === 'car') return 'car'
  if (String(endpointId || '') === TEXT_BACKGROUNDS) return 'background'
  return 'car'
}

async function tryPersistGeneratedImage({
  imageUrl,
  kind,
  metadata,
}: {
  imageUrl: string
  kind: PersistFalKind
  metadata: Record<string, unknown>
}) {
  try {
    return await persistFalImageToSupabase({ imageUrl, kind, metadata })
  } catch (err: unknown) {
    console.error('[supabase] persist failed:', err instanceof Error ? err.message : err)
    await captureServerError(err, 'generate', { step: 'persist', kind })
    return null
  }
}

function getMimeTypeForFile(filePath: string) {
  const ext = path.extname(filePath).toLowerCase()
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg'
  if (ext === '.webp') return 'image/webp'
  return 'image/png'
}

type ImageReference =
  | { upload: () => Promise<string>; response?: never }
  | { upload?: never; response: Response }

function checkImageReference(value: unknown, field: string): ImageReference {
  if (typeof value === 'string' && value.startsWith('data:')) {
    const check = checkImageDataUrl(value, MAX_IMAGE_BYTES)
    if (!check.ok) return { response: imageError(check, field) }
    return { upload: () => uploadImageBuffer(check.buffer, check.mime) }
  }
  if (isTrustedImageUrl(value)) return { upload: async () => value }
  return {
    response: Response.json(
      { error: `${field} must be an image data URL or a fal.ai / Motor Element storage URL`, code: 'UNTRUSTED_IMAGE_HOST' },
      { status: 400 },
    ),
  }
}

async function queuedResponse(queued: unknown, endpointId: string, kind: GenerationKind) {
  const requestId = getFalQueueId(queued)
  const user = await getSessionUser().catch(() => null)
  await recordGenerationJob({ requestId, endpointId, kind, admin: isAdminUser(user) })
  return Response.json({ requestId, endpointId, status: 'IN_QUEUE' })
}

function textTooLong(...values: unknown[]) {
  return values.some((v) => typeof v === 'string' && v.length > MAX_TEXT_LENGTH)
}

function generationSessionId() {
  const store = cookies()
  const existing = store.get(SESSION_COOKIE)?.value
  if (existing && /^[0-9a-f-]{36}$/.test(existing)) return existing
  const sid = randomUUID()
  store.set(SESSION_COOKIE, sid, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 30 * DAY_SEC,
  })
  return sid
}

async function enforceGenerationLimits(request: Request) {
  const user = await getSessionUser().catch(() => null)
  if (isAdminUser(user)) return null
  const sessionKey = user ? `user:${user.id}` : `sid:${generationSessionId()}`
  return enforceRateLimits([
    ipRule(request, 'generate', 10, 10 * 60, 'You are generating designs too quickly. Please wait a few minutes and try again.'),
    ipRule(request, 'generate-day', 60, DAY_SEC, 'Daily design limit reached for this network. Please try again tomorrow.'),
    {
      key: `generate:quota:${sessionKey}`,
      limit: SESSION_QUOTA,
      windowSec: DAY_SEC,
      code: 'GENERATION_QUOTA_EXCEEDED',
      message: `You have used all ${SESSION_QUOTA} design generations for today. Please come back tomorrow, or contact us if you need more.`,
    },
  ])
}

async function handleGenerate(request: Request) {
  const apiKey = process.env.FAL_API_KEY
  if (!apiKey || typeof apiKey !== 'string') {
    return Response.json({ error: 'Server missing FAL_API_KEY' }, { status: 500 })
  }

  const parsed = await readJsonBody(request, MAX_BODY_BYTES)
  if (parsed.response) return parsed.response
  const body = parsed.data
  const {
    action,
    requestId,
    endpointId,
    mode,
    carImageDataUrl,
    customerNotes,
    backgroundImageDataUrl,
    backgroundValue,
    backgroundTweakImageUrl,
    tweakImageUrl,
  } = body

  const persistKindForStatus = resolvePersistKind({ mode, endpointId })

  try {
    fal.config({ credentials: apiKey.trim() })

    if (action === 'status' || action === 'cancel') {
      if (!requestId || !endpointId) {
        return Response.json({ error: 'requestId and endpointId are required' }, { status: 400 })
      }
      if (!ALLOWED_ENDPOINTS.has(String(endpointId))) {
        return Response.json({ error: 'Unknown endpointId' }, { status: 400 })
      }
      const limited = await enforceRateLimits([
        ipRule(request, 'generate-status', 1500, 10 * 60),
      ])
      if (limited) return limited
    }

    if (action === 'status') {
      const statusResult = await fal.queue.status(String(endpointId), {
        requestId: String(requestId),
        logs: true,
      })
      const status = String(statusResult?.status || '').toUpperCase()
      if (status === 'COMPLETED') {
        const finalResult = (await fal.queue.result(String(endpointId), {
          requestId: String(requestId),
        })) as {
          data?: { images?: { url?: string }[] }
          images?: { url?: string }[]
          output?: { images?: { url?: string }[] }
        }
        const imageUrl =
          finalResult?.data?.images?.[0]?.url ||
          finalResult?.images?.[0]?.url ||
          finalResult?.output?.images?.[0]?.url
        if (imageUrl && persistKindForStatus === 'car') {
          console.log(`\n[generate-car] Result (no transparency): ${imageUrl}\n`)
        }
        await finishGenerationJob(String(requestId), 'completed')
        let supabase = null
        if (imageUrl) {
          supabase = await tryPersistGeneratedImage({
            imageUrl,
            kind: persistKindForStatus,
            metadata: {
              source: 'fal_queue',
              fal_request_id: String(requestId),
              fal_endpoint_id: String(endpointId),
            },
          })
        }
        return Response.json({
          status: 'COMPLETED',
          requestId: String(requestId),
          endpointId: String(endpointId),
          url: imageUrl || null,
          supabase,
        })
      }
      if (status === 'FAILED' || status === 'CANCELED') {
        await finishGenerationJob(String(requestId), status === 'FAILED' ? 'failed' : 'cancelled')
        const errField = (statusResult as { error?: unknown })?.error
        if (status === 'FAILED') {
          await captureServerError(
            new Error(`fal job failed: ${typeof errField === 'string' ? errField : JSON.stringify(errField ?? null)}`),
            'generate',
            { step: 'fal_status', endpointId: String(endpointId), requestId: String(requestId) }
          )
        }
        return Response.json({
          status,
          requestId: String(requestId),
          endpointId: String(endpointId),
          error: errField ?? `Request ${status.toLowerCase()}`,
        })
      }
      return Response.json({
        status: status || 'IN_PROGRESS',
        requestId: String(requestId),
        endpointId: String(endpointId),
      })
    }

    if (action === 'cancel') {
      await fal.queue.cancel(String(endpointId), { requestId: String(requestId) })
      await finishGenerationJob(String(requestId), 'cancelled')
      return Response.json({
        status: 'CANCELED',
        requestId: String(requestId),
        endpointId: String(endpointId),
      })
    }

    if (action !== 'submit') {
      return Response.json({ error: 'action must be submit, status or cancel' }, { status: 400 })
    }

    if (textTooLong(customerNotes, backgroundValue)) {
      return Response.json(
        { error: `Notes must be ${MAX_TEXT_LENGTH} characters or fewer` },
        { status: 400 }
      )
    }

    if (mode === 'background') {
      if (!backgroundValue || !String(backgroundValue).trim()) {
        return Response.json({ error: 'Background value is required' }, { status: 400 })
      }

      if (backgroundTweakImageUrl) {
        const tweakImage = checkImageReference(backgroundTweakImageUrl, 'backgroundTweakImageUrl')
        if (tweakImage.response) return tweakImage.response
        const limited = await enforceGenerationLimits(request)
        if (limited) return limited
        const tweakImageUrlForFal = await tweakImage.upload()
        const prompt = buildBackgroundTweakPrompt(String(backgroundValue ?? ''))
        console.log(`\n[generate-background-tweak] Prompt sent to Fal (${MODEL_TWEAK}):\n`)
        console.log(prompt)
        const queued = await fal.queue.submit(MODEL_TWEAK, {
          input: {
            prompt,
            image_urls: [tweakImageUrlForFal],
            aspect_ratio: '1:1',
            output_format: 'png',
          },
        })
        return queuedResponse(queued, MODEL_TWEAK, 'background_tweak')
      }

      if (backgroundImageDataUrl) {
        const check = checkImageDataUrl(backgroundImageDataUrl, MAX_IMAGE_BYTES)
        if (!check.ok) return imageError(check, 'backgroundImageDataUrl')
        const limited = await enforceGenerationLimits(request)
        if (limited) return limited
        const imageUrl = await uploadImageBuffer(check.buffer, check.mime)
        const prompt = buildBackgroundPrompt(String(backgroundValue ?? ''))
        console.log(`\n[generate-background-edit] Prompt sent to Fal (${IMAGE_BACKGROUNDS}):\n`)
        console.log(prompt)
        const queued = await fal.queue.submit(IMAGE_BACKGROUNDS, {
          input: {
            prompt,
            image_urls: [imageUrl],
            image_size: '1024x1024',
            background: 'transparent',
            quality: 'high',
          },
        })
        return queuedResponse(queued, IMAGE_BACKGROUNDS, 'background_image')
      }

      const limited = await enforceGenerationLimits(request)
      if (limited) return limited
      const prompt = buildNanoBananaBackgroundPrompt(String(backgroundValue ?? ''))
      console.log(`\n[generate-background-text] Prompt sent to Fal (${TEXT_BACKGROUNDS}):\n`)
      console.log(prompt)
      const queued = await fal.queue.submit(TEXT_BACKGROUNDS, {
        input: { prompt },
      })
      return queuedResponse(queued, TEXT_BACKGROUNDS, 'background_text')
    }

    if (tweakImageUrl) {
      const originalCheck =
        typeof carImageDataUrl === 'string' && carImageDataUrl.length > 0
          ? checkImageDataUrl(carImageDataUrl, MAX_IMAGE_BYTES)
          : null
      if (originalCheck && !originalCheck.ok) return imageError(originalCheck, 'carImageDataUrl')
      const tweakImage = checkImageReference(tweakImageUrl, 'tweakImageUrl')
      if (tweakImage.response) return tweakImage.response
      const limited = await enforceGenerationLimits(request)
      if (limited) return limited
      const tweakImageUrlForFal = await tweakImage.upload()
      const prompt = typeof customerNotes === 'string' ? customerNotes.trim() : ''
      const originalPhotoUrl = originalCheck?.ok
        ? await uploadImageBuffer(originalCheck.buffer, originalCheck.mime)
        : null
      const imageUrls = originalPhotoUrl ? [originalPhotoUrl, tweakImageUrlForFal] : [tweakImageUrlForFal]
      console.log(`\n[generate-car-tweak] Prompt sent to Fal (${FAL_MODEL}):\n`)
      console.log(prompt)
      const queued = await fal.queue.submit(FAL_MODEL, {
        input: {
          prompt,
          image_urls: imageUrls,
          image_size: { width: 1024, height: 1024 },
          quality: 'medium',
          output_format: 'png',
          num_images: 1,
        },
      })
      return queuedResponse(queued, FAL_MODEL, 'car_tweak')
    }

    if (typeof carImageDataUrl !== 'string' || !carImageDataUrl) {
      return Response.json({ error: 'Car image is required' }, { status: 400 })
    }
    const carCheck = checkImageDataUrl(carImageDataUrl, MAX_IMAGE_BYTES)
    if (!carCheck.ok) return imageError(carCheck, 'carImageDataUrl')
    const limited = await enforceGenerationLimits(request)
    if (limited) return limited
    const [styleRefUrl, carImageUrl] = await Promise.all([
      uploadStyleReference(),
      uploadImageBuffer(carCheck.buffer, carCheck.mime),
    ])
    const prompt = buildFullPrompt({
      customerNotes: typeof customerNotes === 'string' ? customerNotes : undefined,
    })
    const imageUrlsForFal = [carImageUrl, styleRefUrl]
    console.log(`\n[generate-car] Prompt sent to Fal (${FAL_MODEL}) with ${imageUrlsForFal.length} image_urls:`)
    console.log(`  [1] (original) ${carImageUrl}`)
    console.log(`  [2] (style-ref) ${styleRefUrl}`)
    console.log(prompt)
    const queued = await fal.queue.submit(FAL_MODEL, {
      input: {
        prompt,
        image_urls: imageUrlsForFal,
        image_size: { width: 1024, height: 1024 },
        quality: 'medium',
        output_format: 'png',
        num_images: 1,
      },
    })
    return queuedResponse(queued, FAL_MODEL, 'car')
  } catch (err: unknown) {
    await captureServerError(err, 'generate', {
      step: action === 'submit' ? 'fal_submit' : `fal_${String(action)}`,
      mode: typeof mode === 'string' ? mode : null,
      endpointId: endpointId ? String(endpointId) : null,
    })
    const falErr = err as { message?: string; body?: unknown }
    const message = falErr?.message || String(err)
    const body =
      falErr?.body && typeof falErr.body === 'object'
        ? JSON.stringify(falErr.body)
        : falErr?.body
    return Response.json(
      { error: body ? `${message}: ${body}` : message },
      { status: 500 }
    )
  }
}

export const POST = withErrorCapture('generate', handleGenerate)
