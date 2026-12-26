const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PII_JSON_PATTERN =
  /("(?:email|name|first_name|last_name|full_name|phone|address|address1|address2|line1|line2|city|state|region|zip|postal_code|postalCode)"\s*:\s*)"(?:[^"\\]|\\.)*"/gi;
const SENSITIVE_QUERY_KEYS = /^(session_id|token|token_hash|code|email|e|t|sig|signature|key)$/i;
const PII_KEY_PATTERN =
  /(email|e_mail|^name$|first_?name|last_?name|full_?name|phone|address|line1|line2|^city$|postal|^zip$|shipping)/i;

export const REDACTED = "[redacted]";

function scrubText(value: string): string {
  return value.replace(PII_JSON_PATTERN, `$1"${REDACTED}"`).replace(EMAIL_PATTERN, "[email]");
}

export function scrubPath(pathname: string): string {
  return pathname.replace(/\/(designs|track-order|auth|s)\/[^/]+/g, `/$1/${REDACTED}`);
}

export function scrubUrl(value: string): string {
  try {
    const parsed = new URL(value);
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (SENSITIVE_QUERY_KEYS.test(key)) parsed.searchParams.set(key, REDACTED);
    }
    parsed.pathname = scrubPath(parsed.pathname);
    return scrubText(parsed.toString());
  } catch {
    return scrubText(value);
  }
}

export function scrubValue(value: unknown, depth = 0): unknown {
  if (typeof value === "string") {
    return /^https?:\/\//.test(value) ? scrubUrl(value) : scrubText(value);
  }
  if (depth > 6 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    out[key] = PII_KEY_PATTERN.test(key) && typeof entry !== "object" ? REDACTED : scrubValue(entry, depth + 1);
  }
  return out;
}

export function scrubError(error: unknown): Error {
  if (error instanceof Error) {
    const copy = new Error(scrubText(error.message));
    copy.name = error.name;
    copy.stack = error.stack ? scrubText(error.stack) : undefined;
    return copy;
  }
  return new Error(scrubText(typeof error === "string" ? error : JSON.stringify(error) ?? String(error)));
}
