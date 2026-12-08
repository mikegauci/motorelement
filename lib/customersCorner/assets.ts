import { randomUUID } from "node:crypto";
import { buildPublicUrl, requireServiceClient } from "@/lib/supabase/storage";
import { CORNER_PHOTO_BUCKET, isCornerPhotoRef } from "@/lib/shop/customersCorner";

const PUBLIC_BUCKET = "artwork";
const CORNER_FOLDER = "customers-corner";
const UPLOAD_FOLDER = `${CORNER_FOLDER}/uploads`;
const SIGNED_PREVIEW_SECONDS = 600;
const UPLOAD_PATH = new RegExp(
  `^${UPLOAD_FOLDER}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|png|webp)$`
);

type StoredObject = { bucket: string; path: string };

function publicPrefix(): string {
  return `${(process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "")}/storage/v1/object/public/`;
}

function parseOwnPublicUrl(url: string): StoredObject | null {
  const prefix = publicPrefix();
  if (!url.startsWith(prefix)) return null;
  let rest: string;
  try {
    rest = decodeURIComponent(url.slice(prefix.length).split("?")[0]);
  } catch {
    return null;
  }
  const slash = rest.indexOf("/");
  if (slash <= 0 || rest.includes("..")) return null;
  return { bucket: rest.slice(0, slash), path: rest.slice(slash + 1) };
}

export function sourceObject(source: string | null | undefined): StoredObject | null {
  if (!source) return null;
  if (isCornerPhotoRef(source)) {
    return { bucket: CORNER_PHOTO_BUCKET, path: source.slice(CORNER_PHOTO_BUCKET.length + 1) };
  }
  return parseOwnPublicUrl(source);
}

export function isCornerUploadPath(path: unknown): path is string {
  return typeof path === "string" && UPLOAD_PATH.test(path);
}

export function cornerUploadUrl(path: string): string {
  return buildPublicUrl(PUBLIC_BUCKET, path);
}

export async function createCornerUpload(extension: "jpg" | "png" | "webp") {
  const path = `${UPLOAD_FOLDER}/${randomUUID()}.${extension}`;
  const { data, error } = await requireServiceClient()
    .storage.from(PUBLIC_BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data?.token) throw new Error(error?.message || "Could not create upload URL");
  return { bucket: PUBLIC_BUCKET, path, token: data.token };
}

export async function publishCornerAsset(
  itemId: string,
  name: "photo" | "mockup",
  source: StoredObject
): Promise<string> {
  const supabase = requireServiceClient();
  const { data: blob, error } = await supabase.storage.from(source.bucket).download(source.path);
  if (error || !blob) throw new Error(`Could not read ${name}: ${error?.message ?? "missing"}`);
  const contentType = blob.type || "image/jpeg";
  const extension = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : "jpg";
  const path = `${CORNER_FOLDER}/${itemId}/${name}-${randomUUID().slice(0, 8)}.${extension}`;
  const { error: uploadError } = await supabase.storage
    .from(PUBLIC_BUCKET)
    .upload(path, blob, { contentType, upsert: false });
  if (uploadError) throw new Error(`Could not publish ${name}: ${uploadError.message}`);
  return buildPublicUrl(PUBLIC_BUCKET, path);
}

export async function removeCornerAssets(urls: (string | null | undefined)[]) {
  const paths = urls
    .map((url) => (url ? parseOwnPublicUrl(url) : null))
    .filter(
      (object): object is StoredObject =>
        !!object && object.bucket === PUBLIC_BUCKET && object.path.startsWith(`${CORNER_FOLDER}/`)
    )
    .map((object) => object.path);
  if (paths.length === 0) return;
  const { error } = await requireServiceClient().storage.from(PUBLIC_BUCKET).remove(paths);
  if (error) console.error("[customers-corner] remove failed", error.message);
}

export async function signedPreviewUrl(source: string | null | undefined): Promise<string | null> {
  if (!source) return null;
  if (!isCornerPhotoRef(source)) return source;
  const object = sourceObject(source)!;
  const { data } = await requireServiceClient()
    .storage.from(object.bucket)
    .createSignedUrl(object.path, SIGNED_PREVIEW_SECONDS);
  return data?.signedUrl ?? null;
}
