import { artworkObject } from "@/lib/downloads/artwork";
const UPLOAD_IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const

type ImageMime = (typeof UPLOAD_IMAGE_MIME_TYPES)[number]

type ImageCheck =
  | { ok: true; buffer: Buffer; mime: ImageMime }
  | { ok: false; status: 400 | 413; error: string }

function sniffImageMime(buffer: Buffer): ImageMime | null {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png'
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg'
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp'
  }
  if (buffer.length >= 6 && /^GIF8[79]a$/.test(buffer.toString('ascii', 0, 6))) {
    return 'image/gif'
  }
  return null
}

function formatMb(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${Math.round(bytes / (1024 * 1024))} MB`
}

export function checkImageBuffer(
  buffer: Buffer,
  maxBytes: number,
  allowed: readonly ImageMime[] = UPLOAD_IMAGE_MIME_TYPES,
): ImageCheck {
  if (buffer.length === 0) return { ok: false, status: 400, error: 'Image is empty' }
  if (buffer.length > maxBytes) {
    return { ok: false, status: 413, error: `Image too large (max ${formatMb(maxBytes)})` }
  }
  const mime = sniffImageMime(buffer)
  if (!mime || !allowed.includes(mime)) {
    return {
      ok: false,
      status: 400,
      error: `Unsupported image type (allowed: ${allowed.map((m) => m.replace('image/', '')).join(', ')})`,
    }
  }
  return { ok: true, buffer, mime }
}

export function checkImageDataUrl(
  value: unknown,
  maxBytes: number,
  allowed: readonly ImageMime[] = UPLOAD_IMAGE_MIME_TYPES,
): ImageCheck {
  if (typeof value !== 'string') return { ok: false, status: 400, error: 'Expected an image data URL' }
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(value)
  if (!match) return { ok: false, status: 400, error: 'Expected a base64 image data URL' }
  if (!allowed.includes(match[1].toLowerCase() as ImageMime)) {
    return {
      ok: false,
      status: 400,
      error: `Unsupported image type (allowed: ${allowed.map((m) => m.replace('image/', '')).join(', ')})`,
    }
  }
  if (Math.floor((match[2].length * 3) / 4) > maxBytes + 3) {
    return { ok: false, status: 413, error: `Image too large (max ${formatMb(maxBytes)})` }
  }
  return checkImageBuffer(Buffer.from(match[2], 'base64'), maxBytes, allowed)
}

export function rejectLargeBody(request: Request, maxBytes: number): Response | null {
  const length = Number(request.headers.get('content-length'))
  if (Number.isFinite(length) && length > maxBytes) return payloadTooLarge(maxBytes)
  return null
}

function payloadTooLarge(maxBytes: number) {
  return Response.json(
    { error: `Request too large (max ${formatMb(maxBytes)})`, code: 'PAYLOAD_TOO_LARGE' },
    { status: 413 },
  )
}

export async function readJsonBody<T = Record<string, unknown>>(
  request: Request,
  maxBytes: number,
): Promise<{ data: T; response?: never } | { data?: never; response: Response }> {
  const tooLarge = rejectLargeBody(request, maxBytes)
  if (tooLarge) return { response: tooLarge }
  const raw = await readBodyWithLimit(request, maxBytes)
  if (!raw) return { response: payloadTooLarge(maxBytes) }
  try {
    return { data: JSON.parse(raw.toString('utf8')) as T }
  } catch {
    return { response: Response.json({ error: 'Invalid JSON body' }, { status: 400 }) }
  }
}

export function imageError(check: Extract<ImageCheck, { ok: false }>, field?: string): Response {
  return Response.json(
    {
      error: field ? `${field}: ${check.error}` : check.error,
      code: check.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_IMAGE',
    },
    { status: check.status },
  )
}

function supabaseHost(): string | null {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL
      ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.toLowerCase()
      : null
  } catch {
    return null
  }
}

const TRUSTED_IMAGE_HOSTS = ['images.printify.com', 'images-api.printify.com']
const TRUSTED_IMAGE_HOST_SUFFIXES = ['fal.media']

export function isTrustedImageUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false
    const host = url.hostname.toLowerCase()
    if (artworkObject(value)) return true
    if (host === supabaseHost()) return true
    if (TRUSTED_IMAGE_HOSTS.includes(host)) return true
    return TRUSTED_IMAGE_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))
  } catch {
    return false
  }
}

export async function readBodyWithLimit(res: Request | Response, maxBytes: number): Promise<Buffer | null> {
  const declared = Number(res.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) {
    await res.body?.cancel().catch(() => {})
    return null
  }
  if (!res.body) return Buffer.alloc(0)
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => {})
      return null
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}
