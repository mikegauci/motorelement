import { SHIPPING_COUNTRIES, SUPPORT_EMAIL } from "@/lib/shop/siteInfo";
import { PRODUCTION_DAYS, SHIPPING_DAYS } from "@/lib/shop/productContent";

const INLINE_TOKENS: Record<string, string> = {
  support_email: SUPPORT_EMAIL,
  production_days: PRODUCTION_DAYS,
  shipping_days: SHIPPING_DAYS,
  shipping_country_count: String(SHIPPING_COUNTRIES.length),
};

export const BLOCK_TOKENS = ["shipping_countries", "cookie_settings_button"] as const;

export type BlockToken = (typeof BLOCK_TOKENS)[number];

export const TOKEN_HELP = [
  ...Object.keys(INLINE_TOKENS).map((token) => `{{${token}}}`),
  ...BLOCK_TOKENS.map((token) => `{{${token}}} (on its own line)`),
];

export function resolveTokens(text: string) {
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (match, token: string) => INLINE_TOKENS[token] ?? match);
}

export function blockToken(line: string): BlockToken | null {
  const match = /^\{\{\s*([a-z_]+)\s*\}\}$/.exec(line.trim());
  if (!match) return null;
  return (BLOCK_TOKENS as readonly string[]).includes(match[1]) ? (match[1] as BlockToken) : null;
}
