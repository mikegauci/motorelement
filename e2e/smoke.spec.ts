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

const FAL_ENDPOINT = "openai/gpt-image-2/edit";
const CAR_PHOTO = "public/images/gallery/builds/supra-before-1.jpg";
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
  await form.getByRole("combobox", { name: "Country or region" }).selectOption("US");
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

test("generate → cart → Stripe test checkout → webhook → admin", async ({ page }) => {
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

  try {
    await page.addInitScript(() => {
      window.localStorage.setItem("me_first_order", "dismissed");
    });
    await mockFal(page);

    await test.step("generate an illustration with fal mocked", async () => {
      await page.goto(`/product/${SMOKE.productSlug}`);
      const reject = page.getByRole("button", { name: "Reject" });
      if (await reject.isVisible().catch(() => false)) await reject.click();

      await page.getByRole("button", { name: "M", exact: true }).click();
      await page.locator('input[type="file"]').first().setInputFiles(CAR_PHOTO);
      await page.getByRole("button", { name: /AI illustration/i }).click();
      await expect(page.getByRole("button", { name: /^Add to cart — / })).toBeEnabled({ timeout: 90_000 });
    });

    await test.step("add to cart and start checkout", async () => {
      await page.getByRole("button", { name: /^Add to cart — / }).first().click();
      await page.getByRole("button", { name: "Proceed to Checkout" }).click();
      await page.waitForURL("**/checkout");
      let checkoutBody: { orderId?: string; url?: string; error?: string } = {};
      await page.route("**/api/checkout", async (route) => {
        const response = await route.fetch();
        checkoutBody = await response.json();
        await route.fulfill({ response, json: checkoutBody });
      });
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
        .select("id, status, customer_email, printify_order_id")
        .eq("id", orderId!)
        .single();
      expect(error).toBeNull();
      expect(
        order?.printify_order_id ?? null,
        `A real Printify order ${order?.printify_order_id} was created. Cancel it in Printify.`
      ).toBeNull();
      expect(order?.status).toBe("paid");
      expect(order?.customer_email).toBe(customerEmail);

      const printifyCalls = await printifyStubRequests();
      expect(printifyCalls.filter((call) => call.method !== "GET")).toEqual([]);
    });

    await test.step("see the order in admin", async () => {
      const admin = await createTempAdmin(supabase, runId);
      adminId = admin.id;
      await page.context().clearCookies();
      await page.goto("/login");
      await page.getByRole("button", { name: "Staff sign-in" }).click();
      await page.locator('input[type="email"]').last().fill(admin.email);
      await page.locator('input[type="password"]').fill(admin.password);
      await page.locator('input[type="password"]').press("Enter");
      await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 });

      await page.goto(`/admin/orders/${orderId}`);
      await expect(page.getByText(orderId!.slice(0, 8), { exact: false }).first()).toBeVisible();
      await expect(page.getByText(/paid/i).first()).toBeVisible();
    });
  } finally {
    await cleanUp(supabase, { orderId, customerEmail, adminId, eventIds, uploads });
  }
});
