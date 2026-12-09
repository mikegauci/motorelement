import type { ContentKey } from "./schemas";

export const FAQ_TAG = "content:faq";
export const REVIEWS_TAG = "content:reviews";

export function contentTag(key: ContentKey) {
  return `content:${key}`;
}
