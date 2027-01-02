const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

Object.assign(process.env, {
  FAL_API_KEY: "fal_fixture",
  RESEND_API_KEY: "re_fixture",
  ADMIN_ALERT_EMAIL: "owner@example.com",
  SITE_URL: "https://shop.example",
  NEXT_PUBLIC_SUPABASE_URL: "https://db.example",
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
});
for (const name of ["SUPABASE_SECRET_KEY", "NEXT_PUBLIC_POSTHOG_KEY", "VERCEL_ENV", "VERCEL"]) delete process.env[name];

const load = require("jiti")(__filename, {
  alias: {
    "@/lib/auth/admin": path.resolve(__dirname, "support/authStub.cjs"),
    "@": path.resolve(__dirname, ".."),
  },
});
const { alertEmptyBalance, describeProviderFailure } = load("../lib/generation/providerError");
const { session } = require("./support/authStub.cjs");
const { POST } = load("../app/api/generate/route");

const LOCKED = "User is locked. Reason: Exhausted balance. Top up your balance at fal.ai/dashboard/billing";
const apiError = (status, detail) => Object.assign(new Error("Forbidden"), { status, body: { detail } });
const nativeFetch = globalThis.fetch;
let hits = 0;
let mails = [];
let mailFails = false;

test.beforeEach(() => {
  hits = 0;
  mails = [];
  mailFails = false;
  globalThis.fetch = async (target, init) => {
    const request = new Request(target, init);
    if (request.url.includes("/rpc/rate_limit_hit")) {
      const body = await request.json();
      if (body.p_key !== "fal-balance-alert") return Response.json([{ allowed: true, hits: 1, retry_after_seconds: 60 }]);
      hits += 1;
      return Response.json([{ allowed: hits <= body.p_limit, hits, retry_after_seconds: 60 }]);
    }
    if (request.url.includes("/rest/v1/rate_limits") && request.method === "DELETE") {
      hits = 0;
      return new Response(null, { status: 204 });
    }
    if (request.url.startsWith("https://api.resend.com/")) {
      if (mailFails) return Response.json({ name: "application_error", message: "down" }, { status: 500 });
      mails.push(await request.json());
      return Response.json({ id: "mail" });
    }
    assert.match(new URL(request.url).hostname, /(^|\.)fal\.(ai|run)$/, `Unexpected request: ${request.url}`);
    return Response.json({ detail: LOCKED }, { status: 403 });
  };
});
test.after(() => {
  globalThis.fetch = nativeFetch;
});

test("staff are told the balance is empty and customers are not", () => {
  const staff = describeProviderFailure(apiError(403, LOCKED), true);
  const customer = describeProviderFailure(apiError(403, LOCKED), false);
  assert.match(staff.error, /balance is empty.*fal\.ai\/dashboard\/billing/);
  assert.equal(customer.status, 503);
  assert.doesNotMatch(customer.error, /fal|balance|billing/i);
  assert.ok(staff.outOfBalance && customer.outOfBalance);
});

test("other failures give staff the reason and keep it from customers", () => {
  const error = apiError(422, [{ msg: "Image could not be read" }, { msg: "Prompt was refused" }]);
  assert.equal(describeProviderFailure(error, true).error, "fal.ai error: Image could not be read; Prompt was refused (422)");
  assert.equal(describeProviderFailure(error, false).error, "Could not generate the image. Please try again.");
  assert.equal(describeProviderFailure(error, true).outOfBalance, false);
  assert.match(describeProviderFailure(null, true).error, /Unknown error/);
});

const submit = () =>
  POST(
    new Request("https://shop.example/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "submit", mode: "background", backgroundValue: "Mountains" }),
    })
  );

test("a refused submit tells staff why", async () => {
  session.user = { id: "staff", email_confirmed_at: "2026-01-01", app_metadata: { role: "admin" } };
  const response = await submit();
  session.user = null;
  assert.match((await response.json()).error, /balance is empty/);
  assert.equal(response.status, 503);
});

test("a refused submit answers customers with a plain message and emails the owner", async () => {
  session.user = { id: "customer", email_confirmed_at: "2026-01-01", app_metadata: {} };
  const response = await submit();
  session.user = null;
  assert.equal((await response.json()).error, "We can't create artwork right now. Please try again later.");
  assert.equal(response.status, 503);
  assert.equal(mails.length, 1);
  assert.match(mails[0].subject, /balance is empty/);
});

test("the owner is emailed once a day", async () => {
  await alertEmptyBalance(LOCKED);
  await alertEmptyBalance(LOCKED);
  assert.equal(mails.length, 1);
});

test("an email that could not be sent is tried again on the next failure", async () => {
  mailFails = true;
  await alertEmptyBalance(LOCKED);
  mailFails = false;
  await alertEmptyBalance(LOCKED);
  assert.equal(mails.length, 1);
});
