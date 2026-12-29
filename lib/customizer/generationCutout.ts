import { buildPublicUrl, getServiceClient } from '@/lib/supabase/storage'

const BUCKET = 'car-images'
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

type GenerationSource = {
  id: string
  imageUrl: string
  cutoutStoragePath: string | null
}

function cutoutPath(generationId: string) {
  return `cutouts/${generationId}.png`
}

export async function findGenerationSource(generationId: unknown): Promise<GenerationSource | null> {
  if (typeof generationId !== 'string' || !UUID_PATTERN.test(generationId)) return null
  const supabase = getServiceClient()
  if (!supabase) return null
  const { data } = await supabase
    .from('generated_car_images')
    .select('id, storage_path, cutout_storage_path')
    .eq('id', generationId)
    .maybeSingle()
  if (!data) return null
  return {
    id: data.id,
    imageUrl: buildPublicUrl(BUCKET, data.storage_path),
    cutoutStoragePath: data.cutout_storage_path,
  }
}

export async function saveGenerationCutout(source: GenerationSource, png: Buffer) {
  if (source.cutoutStoragePath) return
  const supabase = getServiceClient()
  if (!supabase) return
  const path = cutoutPath(source.id)
  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(path, png, { contentType: 'image/png', upsert: true })
  if (uploadError) throw uploadError
  const { error } = await supabase
    .from('generated_car_images')
    .update({ cutout_storage_path: path })
    .eq('id', source.id)
    .is('cutout_storage_path', null)
  if (error) throw error
}
