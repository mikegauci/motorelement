import { NextResponse } from 'next/server'
import { requireAdminApi } from '@/lib/auth/admin'
import {
  createSignedUpload,
  isSignedUploadKind,
  signDownload,
  studioFileObject,
} from '@/lib/downloads/privateDownloads'
import { readJsonBody } from '@/lib/api/imageInput'

export const runtime = 'nodejs'

const STUDIO_UPLOAD_KINDS = ['export', 'print', 'thumbnail'] as const

const FILENAME_PATTERN = /^[a-z0-9][a-z0-9._-]{0,119}\.png$/

function safeFilename(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = value.trim().toLowerCase()
  return FILENAME_PATTERN.test(name) && !name.includes('..') ? name : null
}

function signedLinkPath(ref: string, filename: string) {
  const params = new URLSearchParams({ ref, name: filename })
  return `/api/admin/studio/files?${params.toString()}`
}

export async function POST(request: Request) {
  const auth = await requireAdminApi()
  if (auth.response) return auth.response

  const parsed = await readJsonBody<{ kind?: unknown; filename?: unknown }>(request, 4 * 1024)
  if (parsed.response) return parsed.response
  const { kind, filename: rawFilename } = parsed.data ?? {}
  if (!isSignedUploadKind(kind, STUDIO_UPLOAD_KINDS)) {
    return NextResponse.json({ error: 'Invalid upload kind' }, { status: 400 })
  }
  const filename = kind === 'export' ? safeFilename(rawFilename) : null
  if (kind === 'export' && !filename) {
    return NextResponse.json({ error: 'Invalid filename' }, { status: 400 })
  }

  try {
    const upload = await createSignedUpload(kind)
    return NextResponse.json({
      ...upload,
      ...(upload.ref && filename ? { filename, url: signedLinkPath(upload.ref, filename) } : {}),
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[studio-files] upload url failed', kind, message)
    return NextResponse.json({ error: 'Could not prepare upload' }, { status: 500 })
  }
}

export async function GET(request: Request) {
  const auth = await requireAdminApi()
  if (auth.response) return auth.response

  const { searchParams } = new URL(request.url)
  const object = studioFileObject(searchParams.get('ref'))
  const filename = safeFilename(searchParams.get('name'))
  if (!object || !filename) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const signedUrl = await signDownload(object, filename)
  if (!signedUrl) {
    return NextResponse.json({ error: 'Could not sign file' }, { status: 502 })
  }
  return NextResponse.redirect(signedUrl, {
    status: 302,
    headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  })
}
