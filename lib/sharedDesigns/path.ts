const SHARED_DESIGN_PREFIX = "/s/";
const TOKEN_PATTERN = /^[A-Za-z0-9]{12}$/;

export const SHARE_ARTWORK_MAX_BYTES = 4 * 1024 * 1024;
export const SHARE_ARTWORK_SIZE = { width: 800, height: 1040 };
export const SHARED_DESIGN_KEY_HEADER = "x-remove-key";
export const OWN_LINKS_MAX = 20;

export const SHARE_PAGE_PATH = "/share";

export type SharedDesignSource = "product" | "order" | "account" | "email";
export type OrderShareAccess =
  | { via: "order"; sessionId: string }
  | { via: "email"; token: string }
  | { via: "account" };
export type SharedDesignEvent = "share" | "visit" | "make_yours";
export type SharedTheme = "dark" | "light";

export function isSharedDesignToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

export function isSharedDesignPath(pathname: string) {
  return pathname.startsWith(SHARED_DESIGN_PREFIX);
}

export function sharedDesignPath(token: string) {
  return `${SHARED_DESIGN_PREFIX}${token}`;
}

export function sharedPicturePath(token: string) {
  return `${sharedDesignPath(token)}/picture.jpg`;
}

export function sharedPreviewPath(token: string) {
  return `${sharedDesignPath(token)}/preview.jpg`;
}

export function tokenFromLink(value: string) {
  return /(?:^|\/)([A-Za-z0-9]{12})(?:$|[/?#])/.exec(value.trim())?.[1] ?? null;
}
