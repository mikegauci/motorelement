import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, randomInt } from "node:crypto";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const LENGTH = 16;
const VALID = new RegExp(`^[${ALPHABET}]{${LENGTH}}$`);
const VERSION = "v1";

function deriveKey(purpose: "lookup" | "encryption" | "link") {
  const secret = process.env.GIFT_CARD_SECRET?.trim() ?? "";
  if (secret.length < 32) throw new Error("GIFT_CARD_SECRET needs at least 32 characters");
  return Buffer.from(hkdfSync("sha256", secret, "", `gift-card-${purpose}-v1`, 32));
}

export function hasGiftCardSecret() {
  return (process.env.GIFT_CARD_SECRET?.trim().length ?? 0) >= 32;
}

export function generateGiftCardCode() {
  return Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}

export function normaliseGiftCardCode(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 64) return null;
  const code = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return VALID.test(code) ? code : null;
}

export function formatGiftCardCode(code: string) {
  return code.replace(/(.{4})(?=.)/g, "$1-");
}

export function hashGiftCardCode(code: string) {
  return createHmac("sha256", deriveKey("lookup")).update(code).digest("hex");
}

export function encryptGiftCardCode(code: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey("encryption"), iv);
  cipher.setAAD(Buffer.from(hashGiftCardCode(code)));
  const encrypted = Buffer.concat([cipher.update(code, "utf8"), cipher.final()]);
  return [VERSION, iv, encrypted, cipher.getAuthTag()]
    .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
    .join(".");
}

export function decryptGiftCardCode(stored: string, codeHash: string) {
  const [version, iv, encrypted, tag] = stored.split(".");
  if (version !== VERSION || !iv || !encrypted || !tag) throw new Error("Unreadable gift card code");
  const decipher = createDecipheriv("aes-256-gcm", deriveKey("encryption"), Buffer.from(iv, "base64url"), {
    authTagLength: 16,
  });
  decipher.setAAD(Buffer.from(codeHash));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encrypted, "base64url")), decipher.final()]).toString("utf8");
}

export function signGiftCardLink(purchaseId: string) {
  return createHmac("sha256", deriveKey("link")).update(`print:${purchaseId}`).digest("base64url");
}

export function signGiftCardWallet(payload: string) {
  return createHmac("sha256", deriveKey("link")).update(`wallet:${payload}`).digest("base64url");
}
