import { createHmac } from "node:crypto";
import { expect, test, type Frame, type Page } from "@playwright/test";
import { SMOKE } from "./smokeConfig";
import {
  assertRemoteWebhooksAreSafe,
  cleanUp,
  createTempAdmin,
  fixtureDataUrl,
  postSignedCheckoutCompleted,
  printifyStubRequests,
  serviceClient,
  smokeRunId,
  type UploadedObject,
} from "./support";

function authenticatorCode(secret: string) {
  const bits = Array.from(secret.replace(/=+$/, ""), c =>
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5,"0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map(b => parseInt(b,2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const hash = createHmac("sha1", key).update(counter).digest();
  return String((hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1000000).padStart(6,"0");
}

const FAL_ENDPOINT = "openai/gpt-image-2/edit";
const CAR_PHOTO = "public/images/gallery/builds/supra-before-1.jpg";
const SECOND_CAR_PHOTO = "public/images/gallery/builds/nsx-before.jpg";
const ILLUSTRATION = "public/images/gallery/builds/supra-after.jpg";

async function mockFal(page: Page) {
  const illustration = fixtureDataUrl(ILLUSTRATION, "image/jpeg");
  let polls = 0;
  await page.route("**/api/generate", async (route) => {
    const body = route.request().postDataJSON() as { action?: string };
    if (body.action === "submit") {
      return route.fulfill({
        json: { requestId: "smoke-request", endpointId: FAL_ENDPOINT, status: "IN_QUEUE" },
      });
    }
    if (body.action === "status") {
      polls += 1;
      return route.fulfill({
        json:
          polls < 2
            ? { status: "IN_PROGRESS", requestId: "smoke-request", endpointId: FAL_ENDPOINT }
            : {
                status: "COMPLETED",
                requestId: "smoke-request",
                endpointId: FAL_ENDPOINT,
                url: illustration,
                supabase: null,
              },
      });
    }
    return route.fulfill({ json: { status: "CANCELED" } });
  });
}

async function stripeForm(page: Page): Promise<Frame> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    for (const frame of page.frames()) {
      if (await frame.getByRole("textbox", { name: "Email" }).isVisible().catch(() => false)) return frame;
    }
    await page.waitForTimeout(500);
  }
  throw new Error("Stripe checkout form did not load");
}

async function payOnStripe(page: Page, email: string) {
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000 });
  const form = await stripeForm(page);
  const field = (name: string | RegExp) => form.getByRole("textbox", { name });

  await field("Email").fill(email);
  await field("Full name").fill("Smoke Test");
  const country = form.getByRole("combobox", { name: "Country or region" });
  if (await country.isEnabled().catch(() => false)) await country.selectOption("US");
  await field("Address line 1").fill("123 Test Street");
  await page.keyboard.press("Escape");
  await field("City").fill("Austin");
  const state = form.getByRole("combobox", { name: /State/ });
  if (await state.isVisible().catch(() => false)) await state.selectOption("TX");
  await field(/Postal code|ZIP/).fill("78701");

  await field("Card number").fill("4242424242424242");
  await field(/Expiration/).fill("12 / 34");
  await field("Security code").fill("123");

  const billingSame = form.getByRole("checkbox", { name: /Billing is same as shipping/ });
  if ((await billingSame.count()) > 0 && !(await billingSame.isChecked())) await billingSame.check();

  await form.getByRole("button", { name: "Pay", exact: true }).click();
}

async function addSecondCar(page: Page) {
  await page.getByRole("button", { name: /^Small front \+ large back/ }).click();
  await expect(page.getByRole("button", { name: /^Add your second photo/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Add to cart · / })).toHaveCount(0);
  await page.getByLabel("Upload your second photo").setInputFiles(SECOND_CAR_PHOTO);
  await page.getByRole("button", { name: "Create second illustration" }).click();
  await expect(page.getByText("Front corner car")).toBeVisible({ timeout: 90_000 });
}

async function reachCheckout(
  page: Page,
  {
    slug = SMOKE.productSlug,
    twoCars = false,
    stopBeforeCart = false,
  }: { slug?: string; twoCars?: boolean; stopBeforeCart?: boolean } = {}
) {
    await page.addInitScript(() => {
      window.localStorage.setItem("me_first_order", "dismissed");
    });
    await mockFal(page);

    await test.step("generate an illustration with fal mocked", async () => {
      await page.goto(`/product/${slug}`);
      const reject = page.getByRole("button", { name: "Reject" });
      if (await reject.isVisible().catch(() => false)) await reject.click();

      await page.getByRole("button", { name: "M", exact: true }).click();
      await page.locator('input[type="file"]').first().setInputFiles(CAR_PHOTO);
      await page.getByRole("button", { name: /AI illustration/i }).click();
      await expect(page.getByRole("button", { name: /^Add to cart · / }).first()).toBeEnabled({ timeout: 90_000 });
    });

    if (twoCars) {
      await test.step("add a second car", async () => {
        await addSecondCar(page);
        await expect(page.getByRole("button", { name: /^Add to cart · / }).first()).toBeEnabled({ timeout: 90_000 });
      });
    }

    if (stopBeforeCart) return;

    await test.step("add to cart and open checkout", async () => {
      await page.getByRole("button", { name: /^Add to cart · / }).first().click();
      await page.getByRole("button", { name: "Proceed to Checkout" }).click();
      await page.waitForURL("**/checkout");
    });
}

async function mockWrites(page: Page) {
  const uploads: string[] = [];
  await page.route("**/api/uploads", async route => {
    const {kind} = route.request().postDataJSON();
    uploads.push(kind);
    await route.fulfill({ json: {bucket:kind === "print" ? "private-artwork" : "artwork",
      path:kind + ".png", token:"fixture", publicUrl: SMOKE.baseUrl + "/api/artwork?path=" + kind} });
  });
  await page.route("**/storage/v1/object/upload/sign/**", route => route.fulfill({json:{Key:"fixture"}}));
  await page.route("**/api/artwork?*", route => route.fulfill({path:ILLUSTRATION}));
  await page.route("**/api/approve-transparent", route => route.fulfill({path:ILLUSTRATION}));
  await page.route("**/api/recommendations", route => route.fulfill({json:{tags:null}}));
  await page.route("**/api/checkout", route => route.fulfill({status:400,json:{error:"Test checkout stopped"}}));
  return uploads;
}

test("customiser through checkout with mocked writes", async ({ page }) => {
  const uploads = await mockWrites(page);
  await reachCheckout(page);
  await page.getByRole("radio", {name:/Express shipping/}).check();
  const request = page.waitForRequest("**/api/checkout");
  await page.getByRole("button", {name:"PAY SECURELY"}).click();
  const body = (await request).postDataJSON();
  expect(uploads).toContain("print");
  expect(JSON.stringify(body.items)).toContain("/api/artwork?path=print");
  expect(body.shippingMethod).toBe("express");
});

for (const slug of [SMOKE.productSlug, SMOKE.hoodieSlug]) {
  test(`two cars on ${slug} with mocked writes`, async ({ page }) => {
    const uploads = await mockWrites(page);
    await reachCheckout(page, { slug, twoCars: true });
    const request = page.waitForRequest("**/api/checkout");
    await page.getByRole("button", { name: "PAY SECURELY" }).click();
    const [item] = (await request).postDataJSON().items;
    expect(uploads).toEqual(expect.arrayContaining(["print", "text", "thumbnail"]));
    expect(item.artworkSide).toBe("back");
    expect(item.artwork.back).toContain("path=print");
    expect(item.artwork.front).toContain("path=text");
  });
}

test("two-car design survives a reload, a swap and going back to one car", async ({ page }) => {
  await mockWrites(page);
  await reachCheckout(page, { twoCars: true, stopBeforeCart: true });
  await page.waitForTimeout(1000);
  await page.reload();
  await expect(page.getByText("Front corner car")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Swap", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Add to cart · / }).first()).toBeEnabled({ timeout: 30_000 });
  await page.getByRole("button", { name: /^Back only/ }).click();
  await expect(page.getByText("Front corner car")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Add to cart · / }).first()).toBeEnabled({ timeout: 30_000 });
});

for (const twoCars of [false, true]) {
test(`${twoCars ? "two cars" : "one car"} → cart → Stripe test checkout → webhook → admin`, async ({ page }) => {
  const supabase = serviceClient();
  const runId = smokeRunId();
  const customerEmail = `delivered+smoke-${runId}@resend.dev`;
  const uploads: UploadedObject[] = [];
  const eventIds: string[] = [];
  let orderId: string | null = null;
  let adminId: string | null = null;

  page.on("response", async (response) => {
    if (!response.url().endsWith("/api/uploads") || !response.ok()) return;
    const body = (await response.json().catch(() => null)) as UploadedObject | null;
    if (body?.bucket && body?.path) uploads.push({ bucket: body.bucket, path: body.path });
  });

  await assertRemoteWebhooksAreSafe();
  const bucket = await supabase.storage.getBucket("private-artwork");
  if (bucket.error || !bucket.data || bucket.data.public) throw new Error("Missing private storage. Use a migrated test project.");
  const preflight = await supabase.from("staff_sessions").select("id").limit(1);
  if (preflight.error || !preflight.data) throw new Error("Run the security migration in a test project before the payment smoke test.");

  try {
    await reachCheckout(page, { twoCars });
    await test.step("start checkout", async () => {
      let checkoutBody: { orderId?: string; url?: string; error?: string } = {};
      await page.route("**/api/checkout", async (route) => {
        const response = await route.fetch();
        checkoutBody = await response.json();
        await route.fulfill({ response, json: checkoutBody });
      });
      const express = page.getByRole("radio", { name: /Express shipping/ });
      await expect(express).toBeVisible();
      await express.check();
      await page.getByRole("button", { name: "PAY SECURELY" }).click();
      await expect.poll(() => checkoutBody.orderId ?? checkoutBody.error ?? null).not.toBeNull();
      expect(checkoutBody.error ?? null).toBeNull();
      orderId = checkoutBody.orderId ?? null;
      expect(checkoutBody.url ?? "").toMatch(/^https:\/\/checkout\.stripe\.com\//);
    });

    let sessionId = "";
    await test.step("pay with a Stripe test card", async () => {
      await payOnStripe(page, customerEmail);
      await page.waitForURL(/\/order-confirmation\?session_id=cs_test_/, { timeout: 90_000 });
      sessionId = new URL(page.url()).searchParams.get("session_id") ?? "";
      expect(sessionId).toMatch(/^cs_test_/);
    });

    await test.step("deliver the signed checkout.session.completed webhook", async () => {
      const result = await postSignedCheckoutCompleted(sessionId);
      eventIds.push(result.eventId);
      expect(result.status, JSON.stringify(result.body)).toBe(200);

      await expect
        .poll(
          async () => {
            const { data } = await supabase.from("order_events").select("type").eq("order_id", orderId!);
            return (data ?? []).map((event) => event.type);
          },
          { timeout: 30_000 }
        )
        .toEqual(expect.arrayContaining(["paid", "printify_dry_run"]));

      const { data: order, error } = await supabase
        .from("orders")
        .select("id, status, customer_email, printify_order_id, shipping_method, amount_shipping")
        .eq("id", orderId!)
        .single();
      expect(error).toBeNull();
      expect(
        order?.printify_order_id ?? null,
        `A real Printify order ${order?.printify_order_id} was created. Cancel it in Printify.`
      ).toBeNull();
      expect(order?.status).toBe("paid");
      expect(order?.customer_email).toBe(customerEmail);
      expect(order?.shipping_method).toBe("express");
      expect(order?.amount_shipping).toBe(1299);

      const { data: dryRuns } = await supabase
        .from("order_events")
        .select("data")
        .eq("order_id", orderId!)
        .eq("type", "printify_dry_run");
      const shippingMethods = (dryRuns ?? []).map(
        (event) => (event.data as { payload?: { shippingMethod?: number } } | null)?.payload?.shippingMethod
      );
      expect(shippingMethods).toContain(3);

      const { data: items } = await supabase
        .from("order_items")
        .select("front_artwork_url, back_artwork_url, customization")
        .eq("order_id", orderId!);
      const lineItems = (dryRuns ?? []).flatMap(
        (event) =>
          (event.data as { payload?: { line_items?: { print_areas?: Record<string, unknown> }[] } } | null)?.payload
            ?.line_items ?? []
      );
      await test.info().attach("printify-line-items", {
        body: JSON.stringify(lineItems, null, 2),
        contentType: "application/json",
      });
      expect(Object.keys(lineItems[0]?.print_areas ?? {}).sort()).toEqual(twoCars ? ["back", "front"] : ["front"]);
      expect(items?.[0]?.customization?.oppositeSideFee ?? null).toBe(twoCars ? 800 : null);

      const printifyCalls = await printifyStubRequests();
      expect(printifyCalls.filter((call) => call.method !== "GET")).toEqual([]);
    });

    await test.step("see the order in admin", async () => {
      const admin = await createTempAdmin(supabase, runId);
      adminId = admin.id;
      await page.context().clearCookies();
      await page.goto(`/login?next=${encodeURIComponent(`/admin/orders/${orderId}`)}`);
      await page.getByRole("button", { name: "Staff sign-in" }).click();
      await page.locator('input[type="email"]').last().fill(admin.email);
      await page.locator('input[type="password"]').fill(admin.password);
      await page.locator('input[type="password"]').press("Enter");
      await page.getByRole("button", {name:"Continue with authenticator"}).click();
      const secret = await page.locator("form code").innerText();
      if (Date.now() % 30000 > 26000) await page.waitForTimeout(4200);
      await page.getByLabel("Six-digit code").fill(authenticatorCode(secret));
      await page.getByRole("button", {name:"Verify", exact:true}).click();
      await page.waitForURL(`**/admin/orders/${orderId}`, { timeout: 30_000 });
      await expect(page.getByText(orderId!.slice(0, 8), { exact: false }).first()).toBeVisible();
      await expect(page.getByText(/paid/i).first()).toBeVisible();
      await expect(page.getByText("Express shipping").first()).toBeVisible();
    });
  } finally {
    await cleanUp(supabase, { orderId, customerEmail, adminId, eventIds, uploads });
  }
});
}
