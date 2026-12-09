export const SITE_CONTENT_BUCKET = "site-content";

export const SITE_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export const SITE_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

const PUBLIC_PATH_MARKER = `/storage/v1/object/public/${SITE_CONTENT_BUCKET}/`;

export function siteContentPathFromUrl(url: string) {
  const index = url.indexOf(PUBLIC_PATH_MARKER);
  return index === -1 ? null : decodeURIComponent(url.slice(index + PUBLIC_PATH_MARKER.length));
}
