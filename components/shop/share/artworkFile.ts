import { canvasToBlob, getCarAlphaBounds, loadImageElement } from "@/components/shop/customizer/helpers";
import { SHARE_ARTWORK_SIZE } from "@/lib/sharedDesigns/path";

export async function reducedArtwork(source: string): Promise<Blob> {
  const image = await loadImageElement(source);
  const bounds = getCarAlphaBounds(image);
  if (!bounds) throw new Error("Your artwork is still loading. Please try again.");
  const { minX, minY, w, h } = bounds;
  const scale = Math.min(1, SHARE_ARTWORK_SIZE.width / w, SHARE_ARTWORK_SIZE.height / h);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const context = canvas.getContext("2d")!;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, minX, minY, w, h, 0, 0, canvas.width, canvas.height);
  return canvasToBlob(canvas, "image/png");
}

export async function fingerprint(artwork: Blob, productSlug: string) {
  const digest = await crypto.subtle.digest("SHA-256", await artwork.arrayBuffer());
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${productSlug}:${hex}`;
}
