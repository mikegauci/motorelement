export const IDLE_MS = 12 * 60 * 60_000;
export const RECENT_MS = 10 * 60_000;

export const ADMIN_PATH_HEADER = "x-admin-path";

export function staffDestination(value: string | null) {
  return value && /^\/admin(\/[a-zA-Z0-9_-]+)*$/.test(value) ? value : "/admin";
}

export function totpTime(claims: { aal?: string; amr?: (string | { method: string; timestamp: number })[] }) {
  if (claims.aal !== "aal2") return 0;
  return Math.max(0, ...(claims.amr ?? []).map(a => typeof a !== "string" && a.method === "totp" ? a.timestamp * 1000 : 0));
}
