import { isSharedDesignToken, OWN_LINKS_MAX, SHARED_DESIGN_KEY_HEADER } from "./path";

const CHECKOUT_KEY = "me_shared_checkout";
const STORAGE_KEY = "me_shared_links";

export interface OwnLink {
  token: string;
  key: string;
  artwork: string;
}

function isOwnLink(value: unknown): value is OwnLink {
  const link = value as Partial<OwnLink> | null;
  return isSharedDesignToken(link?.token) && typeof link?.key === "string" && typeof link?.artwork === "string";
}

function readOwnLinks(): OwnLink[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(stored) ? stored.filter(isOwnLink) : [];
  } catch {
    return [];
  }
}

function writeOwnLinks(links: OwnLink[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(links.slice(0, OWN_LINKS_MAX)));
  } catch {}
}

export function findOwnLink(match: Partial<Pick<OwnLink, "token" | "artwork">>) {
  return readOwnLinks().find((link) => link.token === match.token || link.artwork === match.artwork) ?? null;
}

export function forgetOwnLink(token: string) {
  writeOwnLinks(readOwnLinks().filter((link) => link.token !== token));
}

export function saveOwnLink(link: OwnLink) {
  writeOwnLinks([link, ...readOwnLinks()]);
  // Keep removal keys available after a visit, but only associate this tab's new links.
  try {
    const tokens = [link.token, ...checkoutTokens()].slice(0, OWN_LINKS_MAX);
    window.sessionStorage.setItem(CHECKOUT_KEY, tokens.join(","));
  } catch {}
}

function checkoutTokens(): string[] {
  try {
    return window.sessionStorage.getItem(CHECKOUT_KEY)?.split(",") ?? [];
  } catch {
    return [];
  }
}

export function clearCheckoutLinks() {
  try {
    window.sessionStorage.removeItem(CHECKOUT_KEY);
  } catch {}
}

export async function removeOwnLink({ token, key }: { token: string; key?: string }) {
  const response = await fetch(`/api/shared-designs/${token}`, {
    method: "DELETE",
    headers: key ? { [SHARED_DESIGN_KEY_HEADER]: key } : {},
  }).catch(() => null);
  if (!response?.ok) throw new Error("We couldn't remove the link. Please try again.");
  forgetOwnLink(token);
}

export function ownLinksForCheckout() {
  const tokens = new Set(checkoutTokens());
  const links = readOwnLinks().filter(({ token }) => tokens.has(token)).map(({ token, key }) => ({ token, key }));
  return links.length > 0 ? { ownSharedDesigns: links } : {};
}
