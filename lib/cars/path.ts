export const CARS_PATH = "/cars";

export const CAR_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const CAR_SLUG_MAX = 80;
const RESERVED_SLUG = "preview";

export function isReservedCarSlug(slug: string) {
  return slug === RESERVED_SLUG;
}

export function isCarSlug(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 2 &&
    value.length <= CAR_SLUG_MAX &&
    CAR_SLUG_PATTERN.test(value) &&
    !isReservedCarSlug(value)
  );
}

export function carPath(slug: string) {
  return `${CARS_PATH}/${slug}`;
}
