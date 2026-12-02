import { createHmac, timingSafeEqual } from "crypto";

export type PrintifyCarrier = {
  code?: string;
  tracking_number?: string;
  tracking_url?: string;
};

export type PrintifyOrderEventData = {
  shop_id?: number | string;
  status?: string;
  status_details?: string | null;
  line_item_id?: string;
  shipped_at?: string;
  delivered_at?: string;
  carrier?: PrintifyCarrier;
  skus?: string[];
  line_item_ids?: string[];
};

export type PrintifyWebhookEvent = {
  id: string;
  type: string;
  created_at?: string;
  resource: {
    id: string;
    type: string;
    data?: PrintifyOrderEventData | null;
  };
};

const SIGNATURE_PREFIX = "sha256=";

export function verifyPrintifySignature(
  rawBody: string,
  header: string | null,
  secret: string
): boolean {
  if (!header) return false;
  const received = header.trim().toLowerCase();
  const provided = received.startsWith(SIGNATURE_PREFIX)
    ? received.slice(SIGNATURE_PREFIX.length)
    : received;
  if (!/^[0-9a-f]{64}$/.test(provided)) return false;

  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  return timingSafeEqual(Buffer.from(provided, "hex"), expected);
}

export function parsePrintifyEvent(rawBody: string): PrintifyWebhookEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;

  const event = parsed as Partial<PrintifyWebhookEvent>;
  if (typeof event.id !== "string" || !event.id) return null;
  if (typeof event.type !== "string" || !event.type) return null;
  if (!event.resource || typeof event.resource.id !== "string" || !event.resource.id) {
    return null;
  }
  return event as PrintifyWebhookEvent;
}

export function toIsoTimestamp(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = /^\d{4}-\d{2}-\d{2} /.test(value) ? value.replace(" ", "T") : value;
  const time = Date.parse(normalized);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}
