import { randomUUID } from 'node:crypto'
import { buildPublicUrl, datedPath, requireServiceClient } from '@/lib/supabase/storage'
import { isPrivateDownloadRef, PRIVATE_DOWNLOADS_BUCKET } from '@/lib/shop/downloadArtwork'
import { CORNER_PHOTO_BUCKET } from '@/lib/shop/customersCorner'

const SIGNED_URL_TTL_SECONDS = 60
const PUBLIC_DOWNLOAD_BUCKETS = ['artwork']

type StoredObject = { bucket: string; path: string }

const STUDIO_FILE_REF =
  /^downloads\/studio\/\d{4}-\d{2}-\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/

function publicStoragePrefix(): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!base) return null
  return `${base.replace(/\/$/, '')}/storage/v1/object/public/`
}

type SignedUploadKind = 'export' | 'download' | 'print' | 'thumbnail' | 'corner-photo' | 'designer' | 'design-asset'

const SIGNED_UPLOAD_TARGETS: Record<SignedUploadKind, { bucket: string; folder: string; ext: string }> = {
  export: { bucket: PRIVATE_DOWNLOADS_BUCKET, folder: 'studio', ext: 'png' },
  download: { bucket: PRIVATE_DOWNLOADS_BUCKET, folder: 'pending', ext: 'png' },
  print: { bucket: 'artwork', folder: 'exports', ext: 'png' },
  thumbnail: { bucket: 'artwork', folder: 'exports', ext: 'jpg' },
  'corner-photo': { bucket: CORNER_PHOTO_BUCKET, folder: 'corner', ext: 'jpg' },
  designer: { bucket: 'artwork', folder: 'designer', ext: 'png' },
  'design-asset': { bucket: 'artwork', folder: 'designs', ext: 'png' },
}

const PRIVATE_UPLOAD_BUCKETS = [PRIVATE_DOWNLOADS_BUCKET, CORNER_PHOTO_BUCKET]

export function isSignedUploadKind(
  value: unknown,
  allowed: readonly SignedUploadKind[]
): value is SignedUploadKind {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
}

export async function createSignedUpload(kind: SignedUploadKind) {
  const target = SIGNED_UPLOAD_TARGETS[kind]
  const path = datedPath(target.folder, `${randomUUID()}.${target.ext}`)
  const { data, error } = await requireServiceClient()
    .storage.from(target.bucket)
    .createSignedUploadUrl(path)
  if (error || !data?.token) {
    throw new Error(error?.message || 'Could not create upload URL')
  }
  return {
    bucket: target.bucket,
    path,
    token: data.token,
    ref: PRIVATE_UPLOAD_BUCKETS.includes(target.bucket) ? `${target.bucket}/${path}` : null,
    publicUrl: PRIVATE_UPLOAD_BUCKETS.includes(target.bucket) ? null : buildPublicUrl(target.bucket, path),
  }
}

export function studioFileObject(ref: unknown): StoredObject | null {
  if (typeof ref !== 'string' || !STUDIO_FILE_REF.test(ref)) return null
  return { bucket: PRIVATE_DOWNLOADS_BUCKET, path: ref.slice(PRIVATE_DOWNLOADS_BUCKET.length + 1) }
}

export function storedDownloadObject(source: string | undefined): StoredObject | null {
  if (!source) return null
  if (isPrivateDownloadRef(source as unknown)) {
    return {
      bucket: PRIVATE_DOWNLOADS_BUCKET,
      path: source.slice(PRIVATE_DOWNLOADS_BUCKET.length + 1),
    }
  }
  const prefix = publicStoragePrefix()
  if (!prefix || !source.startsWith(prefix)) return null
  let rest: string
  try {
    rest = decodeURIComponent(source.slice(prefix.length).split('?')[0])
  } catch {
    return null
  }
  const slash = rest.indexOf('/')
  if (slash <= 0) return null
  const bucket = rest.slice(0, slash)
  const path = rest.slice(slash + 1)
  if (!PUBLIC_DOWNLOAD_BUCKETS.includes(bucket) || !path || path.includes('..')) return null
  return { bucket, path }
}

export async function signDownload(object: StoredObject, filename: string): Promise<string | null> {
  const supabase = requireServiceClient()
  const { data, error } = await supabase.storage
    .from(object.bucket)
    .createSignedUrl(object.path, SIGNED_URL_TTL_SECONDS, { download: filename })
  if (error || !data?.signedUrl) {
    console.error('[downloads] sign failed', object.bucket, object.path, error?.message)
    return null
  }
  return data.signedUrl
}
