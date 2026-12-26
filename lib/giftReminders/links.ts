import { createHmac, timingSafeEqual } from "node:crypto";
import { siteUrl } from "@/lib/email/layout";
import { REMINDERS_PATH } from "@/lib/shop/giftIdeas";

const TOKEN_PATTERN = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/;

function secret() {
  return process.env.MARKETING_UNSUBSCRIBE_SECRET?.trim() || null;
}

export function hasReminderSecret() {
  return !!secret();
}

function sign(subscriberId: string, key: string) {
  return createHmac("sha256", key).update(`gift-reminders:${subscriberId}`).digest("base64url");
}

function reminderToken(subscriberId: string) {
  const key = secret();
  if (!key) throw new Error("MARKETING_UNSUBSCRIBE_SECRET is not set");
  return `${subscriberId}.${sign(subscriberId, key)}`;
}

export function remindersPageUrl(subscriberId: string) {
  return `${siteUrl()}${REMINDERS_PATH}?t=${reminderToken(subscriberId)}`;
}

export function stopRemindersHeaders(subscriberId: string) {
  return {
    "List-Unsubscribe": `<${siteUrl()}/api/gift-reminders/stop?t=${reminderToken(subscriberId)}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

export function verifyReminderToken(token: unknown): string | null {
  const key = secret();
  const match = key && typeof token === "string" ? TOKEN_PATTERN.exec(token) : null;
  if (!key || !match) return null;
  return timingSafeEqual(Buffer.from(sign(match[1], key)), Buffer.from(match[2])) ? match[1] : null;
}
