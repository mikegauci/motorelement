import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { requireServiceClient } from "@/lib/supabase/storage";
import { CAR_PHOTO_MAX_BYTES } from "./options";

export const CAR_LIBRARY_BUCKET = "car-library";

const FORMATS = {
  jpeg: { extension: "jpg", contentType: "image/jpeg" },
  png: { extension: "png", contentType: "image/png" },
  webp: { extension: "webp", contentType: "image/webp" },
} as const;

const UPLOAD_PATH =
  /^incoming\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

export function isCarUploadPath(path: string) {
  return UPLOAD_PATH.test(path);
}

export function carThumbPath(id: string) {
  return `thumbs/${id}.webp`;
}

function bucket() {
  return requireServiceClient().storage.from(CAR_LIBRARY_BUCKET);
}

export async function createCarUpload(extension: "jpg" | "png" | "webp") {
  const path = `incoming/${randomUUID()}.${extension}`;
  const { data, error } = await bucket().createSignedUploadUrl(path);
  if (error || !data?.token) throw new Error(error?.message || "Could not create upload URL");
  return { bucket: CAR_LIBRARY_BUCKET, path, token: data.token };
}

export async function removeCarFiles(paths: string[]) {
  const { error } = await bucket().remove(paths);
  if (error) console.error("[car-library] remove failed", error.message);
}

async function put(path: string, data: Buffer, contentType: string) {
  const { error } = await bucket().upload(path, data, { contentType, upsert: false });
  if (error) throw error;
}

export async function processCarUpload(uploadPath: string) {
  const { data: blob, error } = await bucket().download(uploadPath);
  if (error || !blob) throw new Error(error?.message || "Upload not found");
  const source = Buffer.from(await blob.arrayBuffer());

  const { format } = await sharp(source).metadata();
  if (format !== "jpeg" && format !== "png" && format !== "webp") {
    throw new Error("Unsupported image format");
  }
  const { data, info } = await sharp(source)
    .rotate()
    .toFormat(format, format === "png" ? {} : { quality: 95 })
    .toBuffer({ resolveWithObject: true });
  if (data.length > CAR_PHOTO_MAX_BYTES) throw new Error("Processed image is too large");
  const thumb = await sharp(data)
    .resize(640, 640, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();

  const id = randomUUID();
  const storagePath = `photos/${id}.${FORMATS[format].extension}`;
  try {
    await put(storagePath, data, FORMATS[format].contentType);
    await put(carThumbPath(id), thumb, "image/webp");
  } catch (uploadError) {
    await removeCarFiles([storagePath, carThumbPath(id)]);
    throw uploadError;
  }
  return { id, storagePath, width: info.width, height: info.height, bytes: data.length };
}
