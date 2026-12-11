import { NextResponse } from 'next/server'
import { createSignedUpload, isSignedUploadKind } from '@/lib/downloads/privateDownloads'
import { enforceRateLimits, ipRule, isSameOriginRequest } from '@/lib/api/rateLimit'
import { readJsonBody } from '@/lib/api/imageInput'

export const runtime = 'nodejs'

const PUBLIC_UPLOAD_KINDS = ['print', 'thumbnail', 'download', 'corner-photo', 'design-asset'] as const

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const limited = await enforceRateLimits([
    ipRule(request, 'direct-upload', 40, 10 * 60, 'Too many saves. Please wait a few minutes and try again.'),
  ])
  if (limited) return limited

  const parsed = await readJsonBody<{ kind?: unknown }>(request, 1024)
  if (parsed.response) return parsed.response
  const kind = parsed.data?.kind
  if (!isSignedUploadKind(kind, PUBLIC_UPLOAD_KINDS)) {
    return NextResponse.json({ error: 'Invalid upload kind' }, { status: 400 })
  }

  try {
    const { bucket, path, token, ref, publicUrl } = await createSignedUpload(kind)
    return NextResponse.json({ bucket, path, token, ref, publicUrl })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[uploads] signed upload failed', kind, message)
    return NextResponse.json({ error: 'Could not prepare upload' }, { status: 500 })
  }
}
