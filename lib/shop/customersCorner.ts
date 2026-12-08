export const CORNER_PHOTO_BUCKET = 'car-uploads'

const CORNER_PHOTO_REF =
  /^car-uploads\/corner\/\d{4}-\d{2}-\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/

export function isCornerPhotoRef(value: unknown): value is string {
  return typeof value === 'string' && CORNER_PHOTO_REF.test(value)
}
