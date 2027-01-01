import { fal } from '@fal-ai/client'

const FOREGROUND_MASK_MODEL = 'fal-ai/birefnet/v2'
const FOREGROUND_MASK_VARIANTS = {
  light: { model: 'General Use (Light)', operating_resolution: '1024x1024' },
  light2k: { model: 'General Use (Light 2K)', operating_resolution: '2048x2048' },
  heavy: { model: 'General Use (Heavy)', operating_resolution: '1024x1024' },
  dynamic: { model: 'General Use (Dynamic)', operating_resolution: '1024x1024' },
} as const
const FOREGROUND_MASK_MAX_BYTES = 8 * 1024 * 1024

export type ForegroundMaskVariant = keyof typeof FOREGROUND_MASK_VARIANTS

export async function uploadImageBuffer(buffer: Buffer, mime: string): Promise<string> {
  const blob = new Blob([new Uint8Array(buffer)], { type: mime })
  return fal.storage.upload(blob)
}

export async function fetchForegroundMask(
  imageUrl: string,
  variant: ForegroundMaskVariant,
  timeoutMs: number,
): Promise<Buffer> {
  const signal = AbortSignal.timeout(timeoutMs)
  const result = await fal.subscribe(FOREGROUND_MASK_MODEL, {
    input: {
      image_url: imageUrl,
      ...FOREGROUND_MASK_VARIANTS[variant],
      output_format: 'png',
      output_mask: true,
    },
    abortSignal: signal,
  })
  const maskUrl = (result.data as { mask_image?: { url?: string } })?.mask_image?.url
  if (!maskUrl) throw new Error('Foreground mask missing from response')
  const res = await fetch(maskUrl, { signal })
  if (!res.ok) throw new Error(`Foreground mask fetch failed: ${res.status}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (bytes.length > FOREGROUND_MASK_MAX_BYTES) throw new Error('Foreground mask too large')
  return bytes
}
