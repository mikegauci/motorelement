export const PRODUCT_IMAGES_BUCKET = "product-images";

export const PRODUCT_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export const PRODUCT_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

export function productImagePathPrefix(productId: string) {
  return `products/${productId}/`;
}
