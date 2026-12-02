import { randomUUID } from 'node:crypto'
import { datedPath, getServiceClient, requireServiceClient, uploadToStorage } from '@/lib/supabase/storage'
import { isPrivateDownloadRef, PRIVATE_DOWNLOADS_BUCKET } from '@/lib/shop/downloadArtwork'

const SIGNED_URL_TTL_SECONDS = 60
const PUBLIC_DOWNLOAD_BUCKETS = ['artwork']

type StoredObject = { bucket: string; path: string }

export async function persistPrivateDownload(buffer: Buffer): Promise<string | null> {
  const supabase = getServiceClient()
  if (!supabase || !buffer.length) return null
  const path = datedPath('pending', `${randomUUID()}.png`)
  await uploadToStorage(supabase, PRIVATE_DOWNLOADS_BUCKET, path, buffer, 'image/png')
  return `${PRIVATE_DOWNLOADS_BUCKET}/${path}`
}

function publicStoragePrefix(): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!base) return null
  return `${base.replace(/\/$/, '')}/storage/v1/object/public/`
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
