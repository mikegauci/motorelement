import { getServiceClient } from '@/lib/supabase/storage'

export const ORIGINAL_PHOTO_BUCKET = 'car-uploads'

function originalPhotoPath(requestId: string) {
  return `originals/${requestId}`
}

export async function saveOriginalPhoto(requestId: string | undefined, buffer: Buffer, mime: string) {
  const supabase = getServiceClient()
  if (!supabase || !requestId) return
  const { error } = await supabase.storage
    .from(ORIGINAL_PHOTO_BUCKET)
    .upload(originalPhotoPath(requestId), buffer, { contentType: mime, upsert: true })
  if (error) throw error
}

export async function findOriginalPhotoPath(requestId: string): Promise<string | null> {
  const supabase = getServiceClient()
  if (!supabase) return null
  const path = originalPhotoPath(requestId)
  const { data } = await supabase.storage.from(ORIGINAL_PHOTO_BUCKET).exists(path)
  return data ? path : null
}
