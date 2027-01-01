import { fal } from '@fal-ai/client'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { reserve } from '@/lib/api/budget'
import { uploadImageBuffer } from '@/lib/api/fal'
import { makeCutout, requestForegroundMasks } from '@/lib/image/cutout'
import { recordGenerationJob } from '@/lib/generation/jobs'

export const CAR_MODEL = 'openai/gpt-image-2/edit'

export const CAR_OUTPUT = {
  image_size: { width: 1024, height: 1024 },
  quality: 'medium',
  output_format: 'png',
  num_images: 1,
} as const

const STYLE_REFERENCE_PATH = path.join(process.cwd(), 'public', 'style-reference', 'style-reference.png')
const DOWNLOAD_TIMEOUT_MS = 20000

export async function uploadStyleReference() {
  return uploadImageBuffer(await readFile(STYLE_REFERENCE_PATH), 'image/png')
}

export function buildFullPrompt({ customerNotes }: { customerNotes?: string }) {
  const notes = customerNotes?.trim() ?? ''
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

export async function drawCarCutout(photo: Buffer, mime: string, timeoutMs: number): Promise<Buffer> {
  const apiKey = process.env.FAL_API_KEY?.trim()
  if (!apiKey) throw new Error('Set FAL_API_KEY to draw the car')
  if (await reserve('ai')) throw new Error('AI capacity unavailable')
  fal.config({ credentials: apiKey })
  const [styleRefUrl, carImageUrl] = await Promise.all([uploadStyleReference(), uploadImageBuffer(photo, mime)])
  const result = await fal.subscribe(CAR_MODEL, {
    input: {
      prompt: buildFullPrompt({}),
      image_urls: [carImageUrl, styleRefUrl],
      ...CAR_OUTPUT,
    },
    abortSignal: AbortSignal.timeout(Math.max(1, timeoutMs)),
  })
  await recordGenerationJob({
    requestId: result.requestId,
    endpointId: CAR_MODEL,
    kind: 'car',
    admin: true,
    status: 'completed',
  })
  const url = (result.data as { images?: { url?: string }[] }).images?.[0]?.url
  if (!url) throw new Error('No car illustration was returned')
  const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) })
  if (!response.ok) throw new Error('Car illustration download returned ' + response.status)
  return makeCutout(Buffer.from(await response.arrayBuffer()), {
    masksPromise: requestForegroundMasks({ imageUrl: url }),
  })
}
