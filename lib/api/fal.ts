import { fal } from '@fal-ai/client'

export async function uploadImageBuffer(buffer: Buffer, mime: string): Promise<string> {
  const blob = new Blob([new Uint8Array(buffer)], { type: mime })
  return fal.storage.upload(blob)
}
