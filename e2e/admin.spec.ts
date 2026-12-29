import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { authenticatorCode, createTempAdmin, serviceClient, smokeRunId } from "./support";
import { catalogSlug } from "../lib/shop/productSlugs";
import { SMOKE } from "./smokeConfig";

const shots = process.env.ADMIN_SHOTS_DIR;

async function shot(page: Page, name: string) {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
}

async function signIn(page: Page, admin: { email: string; password: string }, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByRole("button", { name: "Staff sign-in" }).click();
  await page.locator('input[type="email"]').last().fill(admin.email);
  await page.locator('input[type="password"]').fill(admin.password);
  await page.locator('input[type="password"]').press("Enter");
}

async function freshCode(page: Page, secret: string, after = 0) {
  while (Math.floor(Date.now() / 30000) <= after || Date.now() % 30000 > 26000) await page.waitForTimeout(500);
  return { code: authenticatorCode(secret), step: Math.floor(Date.now() / 30000) };
}

test("staff sign in with a pasted code, edit an order and reply to a message", async ({ page, context }) => {
  const supabase = serviceClient();
  const runId = smokeRunId();
  const orderId = randomUUID();
  const messageId = randomUUID();
  const title = `Smoke ${runId}`;
  let adminId: string | null = null;

  try {
    const { data: product } = await supabase.from("products").select("id").eq("slug", catalogSlug(SMOKE.productSlug)).single();
    const { data: variants } = await supabase
      .from("product_variants")
      .select("*")
      .eq("product_id", product!.id)
      .eq("enabled", true)
      .eq("available", true)
      .order("price");
    const [current, other] = variants!.filter((row) => row.price === variants![0].price);
    const order = await supabase.from("orders").insert({
      id: orderId,
      channel: "etsy",
      status: "fulfillment_failed",
      total: 0,
      paid_at: new Date().toISOString(),
      shipping_address: {
        name: "Smoke Tester", phone: null, line1: "1 Old Street", line2: null,
        city: "Austin", state: "TX", postalCode: "78701", country: "US",
      },
    });
    expect(order.error).toBeNull();
    const item = await supabase.from("order_items").insert({
      order_id: orderId, product_id: product!.id, quantity: 1, size: current.size, color: current.color,
      price: current.price, printify_product_id: current.printify_product_id,
      printify_variant_id: current.printify_variant_id, illustration_mode: "designer",
    });
    expect(item.error).toBeNull();
    const message = await supabase.from("contact_messages").insert({
      id: messageId, name: "Smoke Tester", email: `delivered+admin-${runId}@resend.dev`,
      subject: "Smoke question", message: "Where is my order?",
    });
    expect(message.error).toBeNull();

    const admin = await createTempAdmin(supabase, runId);
    adminId = admin.id;
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: SMOKE.baseUrl });

    await signIn(page, admin, "/admin/orders");
    await page.getByRole("button", { name: "Set up authenticator" }).click();
    const secret = await page.locator("form code").innerText();
    const first = await freshCode(page, secret);
    await page.getByLabel("Six-digit code").fill(first.code);
    await page.waitForURL("**/admin/orders", { timeout: 30_000 });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/admin/orders?q=${orderId}&status=fulfillment_failed`);
    await page.getByRole("combobox", { name: "Sort", exact: true }).selectOption({ label: "Total · Ascending" });
    await page.waitForURL(url => url.searchParams.get("sort") === "total.asc");
    const filteredOrders = page.url();
    await page.locator(`a[href^="/admin/orders/${orderId}?"]`).click();
    await page.getByRole("link", { name: "Orders", exact: true }).click();
    await expect(page).toHaveURL(filteredOrders);
    await page.setViewportSize({ width: 1280, height: 900 });

    await context.clearCookies();
    await signIn(page, admin, `/admin/orders/${orderId}`);
    const code = page.getByLabel("Six-digit code");
    await expect(code).toBeVisible();
    await expect(code).toBeFocused();
    const second = await freshCode(page, secret, first.step);
    await page.evaluate((value) => navigator.clipboard.writeText(` ${value.slice(0, 3)} ${value.slice(3)} `), second.code);
    await page.keyboard.press("ControlOrMeta+V");
    await page.waitForURL(`**/admin/orders/${orderId}`, { timeout: 30_000 });

    await page.getByRole("button", { name: "Change address" }).click();
    await page.getByLabel("Address", { exact: true }).fill("2 New Street");
    await shot(page, "order-address");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("2 New Street").first()).toBeVisible();

    await page.getByRole("button", { name: "Change size or colour" }).click();
    await page.getByLabel("Size and colour").selectOption(String(other.printify_variant_id));
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(/Item changed from/).first()).toBeVisible();
    const saved = await supabase.from("order_items").select("size, color, price, printify_variant_id").eq("order_id", orderId).single();
    expect(saved.data).toEqual({
      size: other.size, color: other.color, price: current.price, printify_variant_id: other.printify_variant_id,
    });
    await shot(page, "order");

    await page.goto("/admin/messages/replies");
    const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Add reply" }) });
    await form.getByLabel("Name").fill(title);
    await form.getByLabel("Text").fill("Hi {name}, order {order} is on its way.");
    await form.getByRole("button", { name: "Add reply" }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();

    await page.goto(`/admin/messages/${messageId}`);
    await page.getByLabel("Start from a saved reply").selectOption({ label: title });
    await expect(page.getByLabel("Reply", { exact: true })).toHaveValue("Hi Smoke, your order is on its way.");
    await shot(page, "message");
    await page.getByRole("button", { name: "Send reply" }).click();
    await expect(page.getByText("Reply sent").first()).toBeVisible();
    await expect
      .poll(async () => (await supabase.from("contact_replies").select("status").eq("message_id", messageId)).data)
      .toEqual([{ status: "sent" }]);

    for (const path of ["dashboard", "analytics", "orders", "messages", "customers"]) {
      await page.goto(`/admin/${path}`);
      await expect(page.locator("h1").first()).toBeVisible();
      await shot(page, `desktop-${path}`);
    }
    await page.setViewportSize({ width: 375, height: 812 });
    for (const path of ["dashboard", "analytics", "orders", "messages", `orders/${orderId}`, `messages/${messageId}`]) {
      await page.goto(`/admin/${path}`);
      await expect(page.locator("h1").first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(375);
      await shot(page, `phone-${path.split("/").map((part) => part.slice(0, 9)).join("-")}`);
    }
  } finally {
    const removals = [
      await supabase.from("saved_replies").delete().eq("title", title),
      await supabase.from("contact_messages").delete().eq("id", messageId),
      await supabase.from("orders").delete().eq("id", orderId),
    ];
    if (adminId) removals.push((await supabase.auth.admin.deleteUser(adminId)) as never);
    expect(removals.map((result) => result.error)).toEqual(removals.map(() => null));
  }
});
