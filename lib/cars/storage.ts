import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { CAR_LIBRARY_BUCKET } from "@/lib/carLibrary/storage";
import { CAR_PHOTO_MAX_BYTES } from "@/lib/carLibrary/options";
import { requireServiceClient } from "@/lib/supabase/storage";
import { carImages, isUploadedCarImage, type CarDraft } from "./model";

const CAR_PAGES_BUCKET = "car-pages";
const MAX_EDGE = 2400;
const UPLOAD_PATH =
  /^incoming\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

export class CarImageError extends Error {}

type SavedCarImage = { src: string; width: number; height: number };

function bucket() {
  return requireServiceClient().storage.from(CAR_PAGES_BUCKET);
}

export function isCarPageUploadPath(path: string) {
  return UPLOAD_PATH.test(path);
}

export async function createCarPageUpload(extension: "jpg" | "png" | "webp") {
  const path = `incoming/${randomUUID()}.${extension}`;
  const { data, error } = await bucket().createSignedUploadUrl(path);
  if (error || !data?.token) throw new Error(error?.message || "Could not create upload URL");
  return { bucket: CAR_PAGES_BUCKET, path, token: data.token };
}

export async function prepareCarImage(source: Buffer, cutout: boolean) {
  if (source.length > CAR_PHOTO_MAX_BYTES) throw new CarImageError("Images must be 20 MB or smaller.");
  const metadata = await sharp(source).metadata().catch(() => null);
  if (!metadata || !["jpeg", "png", "webp"].includes(metadata.format ?? "")) {
    throw new CarImageError("Use a JPG, PNG or WebP image.");
  }
  let image = sharp(source).rotate();
  if (cutout) {
    const opaque = !metadata.hasAlpha || (await sharp(source).stats()).isOpaque;
    if (opaque) throw new CarImageError("The cut-out needs a transparent background. Use a PNG or WebP export.");
    image = sharp(await image.trim({ background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer());
  }
  return image
    .resize(MAX_EDGE, MAX_EDGE, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 90 })
    .toBuffer({ resolveWithObject: true });
}

async function saveImage(source: Buffer, cutout: boolean): Promise<SavedCarImage> {
  const { data, info } = await prepareCarImage(source, cutout);
  const src = `${randomUUID()}.webp`;
  const { error } = await bucket().upload(src, data, { contentType: "image/webp" });
  if (error) throw new Error(error.message);
  return { src, width: info.width, height: info.height };
}

export async function saveCarPageUpload(path: string, cutout: boolean) {
  try {
    const { data, error } = await bucket().download(path);
    if (error || !data) throw new Error(error?.message || "Upload not found");
    return await saveImage(Buffer.from(await data.arrayBuffer()), cutout);
  } finally {
    await bucket().remove([path]);
  }
}

export async function copyFromCarLibrary(photoId: string) {
  const db = requireServiceClient();
  const { data: photo, error } = await db
    .from("car_library_photos")
    .select("storage_path")
    .eq("id", photoId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!photo) throw new CarImageError("That photo is no longer in the car library.");
  const file = await db.storage.from(CAR_LIBRARY_BUCKET).download(photo.storage_path);
  if (file.error || !file.data) throw new Error(file.error?.message || "Library photo not found");
  return saveImage(Buffer.from(await file.data.arrayBuffer()), false);
}

export async function downloadCarImage(file: string) {
  if (!isUploadedCarImage(file)) return null;
  const { data } = await bucket().download(file);
  return data;
}

export async function removeUnusedCarImages(previous: Pick<CarDraft, "images">, next?: Pick<CarDraft, "images">) {
  const kept = new Set(next ? carImages(next).map(({ src }) => src) : []);
  const unused = carImages(previous)
    .map(({ src }) => src)
    .filter((src) => isUploadedCarImage(src) && !kept.has(src));
  if (unused.length === 0) return;
  const { error } = await bucket().remove(unused);
  if (error) console.error("[cars] image removal failed", error.message);
}
