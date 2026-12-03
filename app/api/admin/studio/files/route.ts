import { NextResponse } from 'next/server'
import { requireAdminApi } from '@/lib/auth/admin'
import { persistPrivateDownload, signDownload, studioFileObject } from '@/lib/downloads/privateDownloads'
import { checkImageBuffer, imageError, rejectLargeBody } from '@/lib/api/imageInput'

export const runtime = 'nodejs'

const MAX_BYTES = 52 * 1024 * 1024
const PNG_ONLY = ['image/png'] as const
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

  const tooLarge = rejectLargeBody(request, MAX_BYTES + 1024 * 1024)
  if (tooLarge) return tooLarge

  try {
    const formData = await request.formData()
    const file = formData.get('file')
    const filename = safeFilename(formData.get('filename'))
    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'Missing PNG file' }, { status: 400 })
    }
    if (!filename) {
      return NextResponse.json({ error: 'Invalid filename' }, { status: 400 })
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: 'File too large (max 52 MB)' }, { status: 413 })
    }
    const check = checkImageBuffer(Buffer.from(await file.arrayBuffer()), MAX_BYTES, PNG_ONLY)
    if (!check.ok) return imageError(check, 'file')

    const ref = await persistPrivateDownload(check.buffer, 'studio')
    if (!ref) {
      return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 })
    }
    return NextResponse.json({ ref, filename, url: signedLinkPath(ref, filename) })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[studio-files] upload failed', message)
    return NextResponse.json({ error: 'Could not save print file' }, { status: 500 })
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
