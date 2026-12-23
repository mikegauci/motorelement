import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { SMOKE } from "./smokeConfig";

export type UploadedObject = { bucket: string; path: string };

export function serviceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Supabase URL and service role key are needed for the smoke test");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function testStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY?.trim() ?? "";
  if (!key.startsWith("sk_test_")) throw new Error("Refusing to use a non-test Stripe key");
  return new Stripe(key);
}

export function fixtureDataUrl(relativePath: string, mime: string): string {
  const bytes = readFileSync(path.join(process.cwd(), relativePath));
  return `data:${mime};base64,${bytes.toString("base64")}`;
}

export function smokeRunId(): string {
  return `${Date.now().toString(36)}${randomBytes(3).toString("hex")}`;
}

export function authenticatorCode(secret: string) {
  const bits = Array.from(secret.replace(/=+$/, ""), c =>
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5,"0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map(b => parseInt(b,2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const hash = createHmac("sha1", key).update(counter).digest();
  return String((hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1000000).padStart(6,"0");
}

export async function createTempAdmin(supabase: SupabaseClient, runId: string) {
  const email = `smoke-admin-${runId}@example.com`;
  const password = `${randomBytes(24).toString("base64url")}Aa1!`;
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { role: "admin" },
  });
  if (error || !data.user) throw new Error(`Temp admin create failed: ${error?.message}`);
  return { id: data.user.id, email, password };
}

export async function assertRemoteWebhooksAreSafe() {
  const endpoints = await testStripe().webhookEndpoints.list({ limit: 100 });
  const remote = endpoints.data.filter(
    (endpoint) =>
      endpoint.status === "enabled" &&
      endpoint.enabled_events.some((event) => event === "*" || event === "checkout.session.completed")
  );
  if (remote.length === 0 || process.env.SMOKE_REMOTE_WEBHOOKS_DRY_RUN === "true") return;
  throw new Error(
    [
      "Stripe test mode also delivers checkout events to:",
      ...remote.map((endpoint) => `  - ${endpoint.url}`),
      "That deployment will process the smoke order too. If it does not have PRINTIFY_DRY_RUN=true it creates a real Printify order.",
      "Set PRINTIFY_DRY_RUN=true there, then rerun with SMOKE_REMOTE_WEBHOOKS_DRY_RUN=true.",
    ].join("\n")
  );
}

export async function postSignedCheckoutCompleted(sessionId: string) {
  const session = await testStripe().checkout.sessions.retrieve(sessionId);
  if (session.livemode) throw new Error("Refusing to replay a live-mode session");
  const eventId = `evt_smoke_${randomUUID().replace(/-/g, "")}`;
  const payload = JSON.stringify({
    id: eventId,
    object: "event",
    api_version: "2025-01-27.acacia",
    created: Math.floor(Date.now() / 1000),
    livemode: false,
    pending_webhooks: 0,
    request: { id: null, idempotency_key: null },
    type: "checkout.session.completed",
    data: { object: session },
  });
  const timestamp = Math.floor(Date.now() / 1000);
  const digest = createHmac("sha256", SMOKE.webhookSecret).update(`${timestamp}.${payload}`).digest("hex");
  const signature = `t=${timestamp},v1=${digest}`;
  const response = await fetch(`${SMOKE.baseUrl}/api/webhooks/stripe`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "stripe-signature": signature },
    body: payload,
  });
  return { eventId, status: response.status, body: await response.json().catch(() => null) };
}

export async function printifyStubRequests(): Promise<{ method: string; path: string }[]> {
  const response = await fetch(`${SMOKE.printifyStubUrl}/__requests`);
  const body = (await response.json()) as { requests: { method: string; path: string }[] };
  return body.requests;
}

export async function cleanUp(
  supabase: SupabaseClient,
  {
    orderId,
    customerEmail,
    adminId,
    eventIds,
    uploads,
  }: {
    orderId: string | null;
    customerEmail: string;
    adminId: string | null;
    eventIds: string[];
    uploads: UploadedObject[];
  }
) {
  const problems: string[] = [];
  const note = (label: string, error: { message: string } | null) => {
    if (error) problems.push(`${label}: ${error.message}`);
  };

  const orderIds = new Set(orderId ? [orderId] : []);
  for (const upload of uploads) {
    const { data } = await supabase
      .from("order_items")
      .select("order_id")
      .or(`front_artwork_url.like.%${upload.path},back_artwork_url.like.%${upload.path}`);
    for (const row of data ?? []) orderIds.add(row.order_id as string);
  }
  if (orderIds.size > 0) {
    const { data: orderEvents } = await supabase
      .from("order_events")
      .select("stripe_event_id")
      .in("order_id", Array.from(orderIds));
    for (const row of orderEvents ?? []) {
      if (typeof row.stripe_event_id === "string" && !eventIds.includes(row.stripe_event_id)) {
        eventIds.push(row.stripe_event_id);
      }
    }
    note("orders", (await supabase.from("orders").delete().in("id", Array.from(orderIds))).error);
  }
  note("marketing emails", (await supabase.from("marketing_emails").delete().eq("email", customerEmail)).error);
  note("customer", (await supabase.from("customers").delete().eq("email", customerEmail)).error);
  if (eventIds.length > 0) {
    note("stripe events", (await supabase.from("stripe_events").delete().in("id", eventIds)).error);
  }

  const byBucket = new Map<string, string[]>();
  for (const upload of uploads) {
    byBucket.set(upload.bucket, [...(byBucket.get(upload.bucket) ?? []), upload.path]);
  }
  for (const [bucket, paths] of Array.from(byBucket.entries())) {
    note(`storage ${bucket}`, (await supabase.storage.from(bucket).remove(paths)).error);
  }

  if (adminId) {
    note("temp admin", (await supabase.auth.admin.deleteUser(adminId)).error);
  }

  if (problems.length > 0) {
    throw new Error(`Smoke test cleanup was incomplete:\n${problems.join("\n")}`);
  }
}
