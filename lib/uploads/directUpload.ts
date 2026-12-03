import { supabase } from '@/lib/supabase/client'

type SignedUploadTarget = {
  bucket: string
  path: string
  token: string
  ref: string | null
  publicUrl: string | null
  filename?: string
  url?: string
}

export async function directUpload(
  endpoint: string,
  body: Record<string, unknown>,
  blob: Blob,
  contentType: string
): Promise<SignedUploadTarget> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const target = (await res.json().catch(() => ({}))) as SignedUploadTarget & { error?: string }
  if (!res.ok) throw new Error(target.error || `Upload failed (${res.status})`)
  const { error } = await supabase.storage
    .from(target.bucket)
    .uploadToSignedUrl(target.path, target.token, blob, { contentType })
  if (error) throw new Error(`Upload failed: ${error.message}`)
  return target
}
