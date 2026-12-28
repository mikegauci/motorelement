import { expect, test, type Frame, type Page } from "@playwright/test";
import sharp from "sharp";
import { SMOKE } from "./smokeConfig";
import {
  assertRemoteWebhooksAreSafe,
  cleanUp,
  authenticatorCode,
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

const US_ADDRESS = { country: "US", city: "Austin", region: "TX", postalCode: "78701" };
const CANADA_ADDRESS = { country: "CA", city: "Toronto", region: "ON", postalCode: "M5V 2T6" };

async function payOnStripe(page: Page, email: string, address = US_ADDRESS) {
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000 });
  const form = await stripeForm(page);
  const field = (name: string | RegExp) => form.getByRole("textbox", { name });

  await field("Email").fill(email);
  await field("Full name").fill("Smoke Test");
  const country = form.getByRole("combobox", { name: "Country or region" });
  if (await country.isEnabled().catch(() => false)) await country.selectOption(address.country);
  await field("Address line 1").fill("123 Test Street");
  await page.keyboard.press("Escape");
  await field("City").fill(address.city);
  const state = form.getByRole("combobox", { name: /State|Province/ });
  if (await state.isVisible().catch(() => false)) await state.selectOption(address.region);
  await field(/Postal code|ZIP/).fill(address.postalCode);

  await field("Card number").fill("4242424242424242");
  await field(/Expiration/).fill("12 / 34");
  await field("Security code").fill("123");

  const billingSame = form.getByRole("checkbox", { name: /Billing is same as shipping/ });
  if ((await billingSame.count()) > 0 && !(await billingSame.isChecked())) await billingSame.check();

  await form.getByRole("button", { name: "Pay", exact: true }).click();
}

async function openTwoCars(page: Page) {
  await page.getByRole("button", { name: "Edit front" }).click();
  const row = page.getByRole("button", { name: /^Two cars/ });
  if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
  await expect(page.getByText("Front corner car")).toBeVisible({ timeout: 30_000 });
}

async function addSecondCar(page: Page) {
  await page.getByRole("button", { name: "Edit back" }).click();
  await page.getByRole("button", { name: /^Second car, large/ }).click();
  await expect(page.getByRole("button", { name: /^Add your second photo/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Add to cart · / })).toHaveCount(0);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /^Upload the (front corner|large back) photo$/ }).click();
  await (await chooser).setFiles(SECOND_CAR_PHOTO);
  await page.getByRole("button", { name: "Create second illustration" }).click();
  await expect(page.getByRole("button", { name: /^Add to cart · / }).first()).toBeEnabled({ timeout: 90_000 });
  await openTwoCars(page);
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

      if (slug !== "custom-car-poster") await page.getByRole("button", { name: "M", exact: true }).click();
      await page.locator('input[type="file"]').first().setInputFiles(CAR_PHOTO);
      await page.getByRole("button", { name: /Instant illustration/i }).click();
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
  expect(body.shippingCountry).toBe("US");
  await page.getByLabel("Ship to").selectOption("CA");
  await expect(page.getByRole("radio", { name: /Express shipping/ })).toHaveCount(0);
  await expect(page.getByRole("radio", { name: /Standard shipping/ })).toBeChecked();
  const canadaRequest = page.waitForRequest("**/api/checkout");
  await page.getByRole("button", { name: "PAY SECURELY" }).click();
  expect((await canadaRequest).postDataJSON()).toMatchObject({ shippingMethod: "standard", shippingCountry: "CA" });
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
  await expect(page.getByRole("button", { name: "Edit front" })).toBeVisible({ timeout: 30_000 });
  await openTwoCars(page);
  await page.getByRole("button", { name: "Swap", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Add to cart · / }).first()).toBeEnabled({ timeout: 30_000 });
  await page.getByRole("button", { name: "Go back to one car" }).click();
  await expect(page.getByText("Front corner car")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Add to cart · / }).first()).toBeEnabled({ timeout: 30_000 });
});

test("logo and text go on the side being edited, for one fee", async ({ page }) => {
  const uploads = await mockWrites(page);
  await reachCheckout(page, { stopBeforeCart: true });
  const cart = page.getByRole("button", { name: /^Add to cart · / }).first();
  const price = async () => Number((await cart.innerText()).replace(/[^0-9.]/g, ""));
  const front = page.getByRole("button", { name: "Edit front" });
  const back = page.getByRole("button", { name: "Edit back" });
  const base = await price();

  await back.click();
  await page.getByRole("button", { name: /^Logo or badge/ }).click();
  await page.getByRole("region", { name: "Design each side" }).getByRole("button", { name: /Toyota/ }).first().click();
  await expect(back).toContainText("Logo");
  await expect.poll(price).toBeGreaterThan(base);
  const withBack = await price();

  await page.getByRole("button", { name: /^Text/ }).click();
  await page.getByPlaceholder(/text/i).first().fill("TYPE R");
  await expect(back).toContainText("Logo, Text");
  expect(await price()).toBe(withBack);

  await page.getByRole("button", { name: "Car on back" }).click();
  await expect(back).toContainText("Car");
  await expect(front).toContainText("Logo, Text");
  expect(await price()).toBe(withBack);
  await page.getByRole("button", { name: "Car on front" }).click();
  await expect(back).toContainText("Logo, Text");

  await front.click();
  await expect(front).toContainText("Car");
  expect(await front.innerText()).not.toMatch(/Logo|Text/i);
  await page.getByRole("button", { name: /^Logo or badge/ }).click();
  await page.getByRole("region", { name: "Design each side" }).getByRole("button", { name: /Toyota/ }).first().click();
  await page.getByRole("button", { name: /^Text/ }).click();
  await page.getByPlaceholder(/text/i).first().fill("MY CAR");
  await expect(front).toContainText("Car, Logo, Text");
  await expect(back).toContainText("Logo, Text");
  expect(await price()).toBe(withBack);
  await page.getByRole("button", { name: "Under the logo" }).click();
  await expect(page.getByText("Sits under your logo.")).toBeVisible();

  await back.click();
  await expect(page.getByPlaceholder(/text/i).first()).toHaveValue("TYPE R");
  await expect(page.getByText("Sits under your logo.")).toBeVisible();
  await page.waitForTimeout(1000);
  await page.reload();
  await expect(back).toContainText("Logo, Text", { timeout: 30_000 });
  await expect(front).toContainText("Car, Logo, Text");
  await expect(cart).toBeEnabled({ timeout: 30_000 });
  await cart.click();
  await page.getByRole("button", { name: "Proceed to Checkout" }).click();
  await page.waitForURL("**/checkout");
  const request = page.waitForRequest("**/api/checkout");
  await page.getByRole("button", { name: "PAY SECURELY" }).click();
  const [item] = (await request).postDataJSON().items;
  expect(uploads).toEqual(expect.arrayContaining(["print", "text"]));
  expect(item.artworkSide).toBe("front");
  expect(item.artwork.front).toContain("path=print");
  expect(item.artwork.back).toContain("path=text");
});

test("a design saved before each side had its own items still opens", async ({ page }) => {
  await mockWrites(page);
  await reachCheckout(page, { stopBeforeCart: true });
  await page.waitForTimeout(1000);
  await page.addInitScript(() => {
    const key = "car-vector-session-v1";
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!saved?.sideLogos || sessionStorage.getItem("old-design")) return;
    sessionStorage.setItem("old-design", "1");
    delete saved.sideLogos;
    saved.addTextEnabled = true;
    saved.textPlacement = "opposite";
    saved.textLayers = [{ id: "old", text: "OLD TEXT", xPct: 0.5, yPct: 0.1, fontSizePct: 0.08, visible: true }];
    saved.printZoneCornerImage = {
      enabled: true, src: "/presets/badges/corner/toyota-white.png", presetId: "badge-toyota",
      side: "front", corner: "top-right", sizePct: 0.12,
    };
    sessionStorage.setItem(key, JSON.stringify(saved));
  });
  await page.reload();
  await expect(page.getByRole("button", { name: "Edit back" })).toContainText("Text", { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Edit front" })).toContainText("Car, Logo");
  await expect(page.getByRole("button", { name: /^Add to cart · / }).first()).toBeEnabled({ timeout: 30_000 });
});

test("a corner logo is not cut off on a tall poster", async ({ page }) => {
  await mockWrites(page);
  await reachCheckout(page, { slug: "custom-car-poster", stopBeforeCart: true });
  const mockup = page.getByLabel("Product mockup preview").first();
  const darkCornerPixels = () =>
    mockup.evaluate((element) => {
      const canvas = element as HTMLCanvasElement;
      const { width, height } = canvas;
      const { data } = canvas.getContext("2d")!.getImageData(width * 0.6, height * 0.1, width * 0.18, height * 0.1);
      let dark = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] < 80) dark += 1;
      return dark;
    });
  await expect(mockup).toBeVisible();
  expect(await darkCornerPixels()).toBe(0);
  await page.getByRole("button", { name: /^Logo or badge/ }).click();
  await page.getByRole("region", { name: "Design each side" }).getByRole("button", { name: /Toyota/ }).first().click();
  await expect.poll(darkCornerPixels).toBeGreaterThan(50);
});

test("two-car designs take a logo and text on each side", async ({ page }) => {
  await mockWrites(page);
  await reachCheckout(page, { twoCars: true, stopBeforeCart: true });
  const cart = page.getByRole("button", { name: /^Add to cart · / }).first();
  const label = await cart.innerText();
  for (const side of ["front", "back"]) {
    const edit = page.getByRole("button", { name: `Edit ${side}` });
    await edit.click();
    await page.getByRole("button", { name: /^Logo or badge/ }).click();
    await page.getByRole("region", { name: "Design each side" }).getByRole("button", { name: /Toyota/ }).first().click();
    await page.getByRole("button", { name: /^Text/ }).click();
    await page.getByPlaceholder(/text/i).first().fill(side.toUpperCase());
    await expect(edit).toContainText("Logo, Text");
  }
  await page.getByRole("button", { name: "Edit front" }).click();
  await expect(page.getByText("Sits under your logo.")).toBeVisible();
  await expect(cart).toBeEnabled({ timeout: 30_000 });
  expect(await cart.innerText()).toBe(label);
});

async function startDesignerOrder(page: Page) {
  const uploads = await mockWrites(page);
  await page.route("**/api/save-artwork", (route) =>
    route.fulfill({ json: { publicUrl: `${SMOKE.baseUrl}/api/artwork?path=reference` } })
  );
  await page.addInitScript(() => window.localStorage.setItem("me_first_order", "dismissed"));
  await page.goto(`/product/${SMOKE.productSlug}`);
  const reject = page.getByRole("button", { name: "Reject" });
  if (await reject.isVisible().catch(() => false)) await reject.click();
  await page.getByRole("button", { name: "M", exact: true }).click();
  await page.locator('input[type="file"]').first().setInputFiles(CAR_PHOTO);
  await page.getByRole("button", { name: /Designer illustration/i }).click();
  const cart = page.getByRole("button", { name: /^Add to cart · / }).first();
  await expect(cart).toBeEnabled({ timeout: 30_000 });
  return { uploads, cart, price: async () => Number((await cart.innerText()).replace(/[^0-9.]/g, "")) };
}

async function addLogoAndText(page: Page, side: string) {
  const edit = page.getByRole("button", { name: `Edit ${side}` });
  await edit.click();
  await page.getByRole("button", { name: /^Logo or badge/ }).click();
  await page.getByRole("region", { name: "Design each side" }).getByRole("button", { name: /Toyota/ }).first().click();
  await page.getByRole("button", { name: /^Text/ }).click();
  await page.getByPlaceholder(/text/i).first().fill(side.toUpperCase());
  await expect(edit).toContainText("Logo, Text");
}

async function checkoutItem(page: Page) {
  await page.getByRole("button", { name: "Proceed to Checkout" }).click();
  await page.waitForURL("**/checkout");
  const request = page.waitForRequest("**/api/checkout");
  await page.getByRole("button", { name: "PAY SECURELY" }).click();
  return (await request).postDataJSON().items[0];
}

async function shot(page: Page, name: string) {
  if (!process.env.LAYOUT_SHOTS) return;
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${process.env.LAYOUT_SHOTS}/${name}.png` });
}

test("designer orders take a logo and text on each side", async ({ page }) => {
  const { uploads, cart, price } = await startDesignerOrder(page);
  const base = await price();
  await addLogoAndText(page, "front");
  expect(await price()).toBe(base);
  await shot(page, "designer-front");
  await addLogoAndText(page, "back");
  await expect.poll(price).toBe(base + 8);
  await shot(page, "designer-back");
  await page.waitForTimeout(1000);
  await page.reload();
  await expect(page.getByRole("button", { name: "Edit back" })).toContainText("Logo, Text", { timeout: 30_000 });
  await expect(cart).toBeEnabled({ timeout: 30_000 });
  await expect(async () => {
    await cart.click();
    await expect(page.getByRole("button", { name: "Proceed to Checkout" })).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
  const { designer, illustrationMode } = await checkoutItem(page);
  expect(illustrationMode).toBe("designer");
  expect(uploads).not.toContain("print");
  for (const side of ["front", "back"]) {
    expect(designer.designerLayout[side].texts[0].text).toBe(side.toUpperCase());
    expect(designer.designerLayout[side].logo.url).toContain("path=reference");
    expect(designer.designerLayout[side].previewUrl).toContain("path=thumbnail");
  }
});

test("designer orders take a second car without creating an illustration", async ({ page }) => {
  const { cart, price } = await startDesignerOrder(page);
  const base = await price();
  await page.getByRole("button", { name: "Edit back" }).click();
  await page.getByRole("button", { name: /^Second car, large/ }).click();
  await expect(page.getByRole("button", { name: /^Add your second photo/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Create second illustration" })).toHaveCount(0);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /^Upload the (front corner|large back) photo$/ }).click();
  await (await chooser).setFiles(SECOND_CAR_PHOTO);
  await expect(cart).toBeEnabled({ timeout: 30_000 });
  expect(await price()).toBe(base + 8);
  await openTwoCars(page);
  await page.locator("#second-car-notes").fill("Lower it");
  await shot(page, "designer-two-cars");
  await cart.click();
  const { designer } = await checkoutItem(page);
  expect(designer.artworkSide).toBe("back");
  expect(designer.designerLayout.secondCar).toMatchObject({ notes: "Lower it", smallCar: "first" });
  expect(designer.designerLayout.secondCar.photoUrl).toContain("path=reference");
  expect(designer.designerLayout.front.previewUrl).toContain("path=thumbnail");
  expect(designer.designerLayout.back.previewUrl).toContain("path=thumbnail");
});

async function printedCorners(file: Buffer, visibleRatio: number) {
  const { data, info } = await sharp(file).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  const visibleHeight = Math.min(info.height, info.width / visibleRatio);
  const top = (info.height - visibleHeight) / 2;
  const inked = (x: number, y: number) => data[y * info.width + x] > 40;
  const columns: number[] = [];
  let firstRow = info.height;
  for (let x = 0; x < info.width; x += 2) {
    for (let y = 0; y < info.height; y += 2) {
      if (!inked(x, y)) continue;
      if (columns.at(-1) !== x) columns.push(x);
      firstRow = Math.min(firstRow, y);
    }
  }
  const gaps = columns.slice(1).map((x, i) => ({ at: columns[i], size: x - columns[i] }));
  return {
    left: columns[0] / info.width,
    right: 1 - columns.at(-1)! / info.width,
    top: (firstRow - top) / visibleHeight,
    middleGap: Math.max(0, ...gaps.filter(({ at }) => at > info.width * 0.1).map(({ size }) => size)) / info.width,
  };
}

async function savedPrints(page: Page) {
  const files: Record<string, Buffer> = {};
  await page.route("**/storage/v1/object/upload/sign/**", async (route) => {
    const body = route.request().postDataBuffer();
    const kind = /(print|text)\.png/.exec(route.request().url())?.[1];
    const start = body?.indexOf(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ?? -1;
    if (kind && start >= 0) files[kind] = body!.subarray(start);
    await route.fulfill({ json: { Key: "fixture" } });
  });
  return files;
}

for (const { slug, ratio, twoCars } of [
  { slug: SMOKE.productSlug, ratio: 3951 / 4919, twoCars: true },
  { slug: SMOKE.hoodieSlug, ratio: 1.5, twoCars: true },
  { slug: SMOKE.hoodieSlug, ratio: 1.5, twoCars: false },
]) {
  test(`corner items print in the corners of ${slug} with ${twoCars ? "two cars" : "one car"}`, async ({ page }) => {
    await mockWrites(page);
    const files = await savedPrints(page);
    await reachCheckout(page, { slug, twoCars, stopBeforeCart: true });
    if (!twoCars) await page.getByRole("button", { name: "Car on back" }).click();
    await page.getByRole("button", { name: "Edit front" }).click();
    if (!twoCars) {
      await page.getByRole("button", { name: /^Logo or badge/ }).click();
      await page.getByRole("region", { name: "Design each side" }).getByRole("button", { name: /Toyota/ }).first().click();
    }
    await page.getByRole("button", { name: /^Text/ }).click();
    await page.getByPlaceholder(/text/i).first().fill("A VERY LONG LINE OF CORNER TEXT");
    if (!twoCars) await page.getByRole("group", { name: "Text position" }).getByRole("button", { name: "Top left" }).click();
    await page.getByRole("slider", { name: /Font size/ }).fill("20");
    await page.waitForTimeout(1500);
    await shot(page, `corners-${slug}-${twoCars ? "two" : "one"}`);
    const cart = page.getByRole("button", { name: /^Add to cart · / }).first();
    await expect(cart).toBeEnabled({ timeout: 30_000 });
    await cart.click();
    await expect.poll(() => !!files.text, { timeout: 60_000 }).toBe(true);
    const corners = await printedCorners(files.text, ratio);
    for (const edge of [corners.left, corners.right, corners.top]) {
      expect(edge).toBeGreaterThanOrEqual(0);
      expect(edge).toBeLessThan(0.025);
    }
    expect(corners.middleGap).toBeGreaterThan(0.01);
  });
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });

  test("the small car, logo and text on the front can be resized and dragged", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("me_gesture_guide_seen", "1"));
    await mockWrites(page);
    await reachCheckout(page, { twoCars: true, stopBeforeCart: true });
    const reject = page.getByRole("button", { name: "Reject" });
    if (await reject.isVisible().catch(() => false)) await reject.click();
    await addLogoAndText(page, "front");
    await page.getByRole("button", { name: /^Logo or badge/ }).click();
    await expect(page.getByRole("group", { name: "Logo position" }).getByRole("button")).toHaveCount(2);
    await shot(page, "phone-logo-panel");
    await page.getByRole("button", { name: /preview/i }).last().click();
    const preview = page.getByLabel("Mockup preview", { exact: true });
    await expect(preview).toBeVisible();
    await page.waitForTimeout(800);
    const chips = page.getByRole("group", { name: "Choose what to move or resize" }).last();
    const corner = (item: string) =>
      page.getByRole("group", { name: `${item} position`, exact: true }).last().locator('[aria-pressed="true"]');

    const drag = async (dx: number, dy: number) => {
      await preview.evaluate(
        async (element, [moveX, moveY]) => {
          const box = element.getBoundingClientRect();
          const at = (type: string, x: number, y: number) =>
            element.dispatchEvent(
              new PointerEvent(type, { pointerId: 7, pointerType: "touch", bubbles: true, cancelable: true, clientX: x, clientY: y })
            );
          const frame = () => new Promise((done) => requestAnimationFrame(() => done(null)));
          const x = box.left + box.width / 2;
          const y = box.top + box.height / 2;
          at("pointerdown", x, y);
          at("pointermove", x + 12 * Math.sign(moveX), y + 12 * Math.sign(moveY));
          for (let step = 1; step <= 6; step += 1) {
            at("pointermove", x + (box.width * moveX * step) / 6, y + (box.height * moveY * step) / 6);
            await frame();
          }
          await frame();
          at("pointerup", x + box.width * moveX, y + box.height * moveY);
        },
        [dx, dy]
      );
      await page.waitForTimeout(400);
    };

    await shot(page, "phone-front-start");
    await chips.getByRole("button", { name: "Small car" }).click();
    await expect(corner("Small car")).toHaveAccessibleName("Top right");
    await page.getByRole("group", { name: "Small car size" }).last().getByRole("button", { name: "Larger" }).click();
    await drag(0, 0.5);
    await expect(corner("Small car")).toHaveAccessibleName("Bottom right");
    await shot(page, "phone-front-car-moved");

    await chips.getByRole("button", { name: /^Text/ }).click();
    await expect(corner("Text: FRONT")).toHaveAccessibleName("Top left");
    await drag(0, 0.5);
    await expect(corner("Text: FRONT")).toHaveAccessibleName("Bottom left");
    await shot(page, "phone-front-text-moved");

    await chips.getByRole("button", { name: "Corner badge" }).click();
    await drag(0.5, 0);
    await expect(corner("Corner badge")).toHaveAccessibleName("Top right");
    await chips.getByRole("button", { name: /^Text/ }).click();
    await drag(0.5, 0);
    await expect(corner("Text: FRONT")).toHaveAccessibleName("Bottom right");
    await page.getByRole("group", { name: "Text: FRONT size" }).last().getByRole("button", { name: "Larger" }).click();
    await chips.getByRole("button", { name: "Small car" }).click();
    await expect(corner("Small car")).toHaveAccessibleName("Bottom left");
    await shot(page, "phone-front-swapped");
  });
});

test("switching to a designer keeps both sides", async ({ page }) => {
  await mockWrites(page);
  await reachCheckout(page, { stopBeforeCart: true });
  await addLogoAndText(page, "front");
  await addLogoAndText(page, "back");
  await page.getByRole("button", { name: "Prefer a designer?" }).click();
  await page.getByRole("button", { name: "Send to our designer" }).click();
  for (const side of ["front", "back"]) {
    await expect(page.getByRole("button", { name: `Edit ${side}` })).toContainText("Logo, Text");
  }
  await page.getByRole("button", { name: "Switch to Instant" }).click();
  await expect(page.getByRole("button", { name: "Edit back" })).toContainText("Logo, Text");
  await expect(page.getByRole("button", { name: /^Add to cart · / }).first()).toBeEnabled({ timeout: 30_000 });
});

test("a designer order saved with one logo and all text on one side still opens", async ({ page }) => {
  await startDesignerOrder(page);
  await page.waitForTimeout(1000);
  await page.addInitScript(() => {
    const key = "car-vector-session-v1";
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!saved || sessionStorage.getItem("old-design")) return;
    sessionStorage.setItem("old-design", "1");
    saved.addTextEnabled = true;
    saved.textPlacement = "opposite";
    saved.textLayers = [{ id: "old", side: "front", text: "OLD TEXT", xPct: 0.5, yPct: 0.1, fontSizePct: 0.08, visible: true }];
    saved.printZoneCornerImage = {
      enabled: true, src: "/presets/badges/corner/toyota-white.png", presetId: "badge-toyota",
      side: "front", corner: "top-right", sizePct: 0.12,
    };
    sessionStorage.setItem(key, JSON.stringify(saved));
  });
  await page.reload();
  await expect(page.getByRole("button", { name: "Edit back" })).toContainText("Text", { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Edit front" })).toContainText("Car, Logo");
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test.beforeEach(async ({ context }) => {
    await context.addCookies([{ name: "me_consent", value: "rejected", url: SMOKE.baseUrl }]);
  });

  test("cookie choices can be tapped on a product page", async ({ page, context }) => {
    await context.clearCookies();
    await page.goto(`/product/${SMOKE.productSlug}`);
    const banner = page.getByRole("dialog", { name: "Cookie preferences" });
    await expect(banner).toBeVisible();
    await banner.getByRole("button", { name: "Reject" }).tap({ timeout: 5_000 });
    await expect(banner).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Continue/i }).last()).toBeVisible();
  });

  test("review rows follow a swipe both ways and still let the page scroll", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("me_first_order", "dismissed"));
    await page.goto("/");
    const reject = page.getByRole("button", { name: "Reject" });
    if (await reject.isVisible().catch(() => false)) await reject.click();
    const cdp = await page.context().newCDPSession(page);
    const rows = page.locator("[data-review-row]:visible");
    await expect(rows).toHaveCount(2);

    for (const index of [0, 1]) {
      const row = rows.nth(index);
      const cards = row.locator("[data-review-track]");
      const swipe = async (dx: number, dy: number) => {
        await row.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
        await page.waitForTimeout(400);
        const box = (await row.boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        const position = () => cards.evaluate((element) => element.getBoundingClientRect().left);
        const scroll = () => page.evaluate(() => window.scrollY);
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        const from = { left: await position(), scroll: await scroll() };
        for (let step = 1; step <= 10; step += 1) {
          await cdp.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x: x + (dx * step) / 10, y: y + (dy * step) / 10 }],
          });
          await page.waitForTimeout(16);
        }
        const moved = (await position()) - from.left;
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await page.waitForTimeout(300);
        return { moved, scrolled: (await scroll()) - from.scroll };
      };
      const loop = await cards.evaluate((element) => (element as HTMLElement).offsetWidth / 3);
      const wrapped = (value: number) => ((((value + loop / 2) % loop) + loop) % loop) - loop / 2;

      const flick = async () => {
        const box = (await row.boundingBox())!;
        const x = box.x + box.width * 0.75;
        const y = box.y + box.height / 2;
        const from = await cards.evaluate((element) => element.getBoundingClientRect().left);
        await cdp.send("Input.synthesizeScrollGesture", {
          x,
          y,
          xDistance: -150,
          speed: 1500,
          preventFling: false,
          gestureSourceType: "touch",
        });
        await page.waitForTimeout(100);
        return wrapped((await cards.evaluate((element) => element.getBoundingClientRect().left)) - from);
      };

      const left = await swipe(-120, 0);
      expect(wrapped(left.moved)).toBeLessThan(-80);
      expect(await flick()).toBeLessThan(-200);
      expect(Math.abs(left.scrolled)).toBeLessThan(5);
      expect(wrapped((await swipe(-120, 40)).moved)).toBeLessThan(-80);
      expect(wrapped((await swipe(120, 0)).moved)).toBeGreaterThan(80);
      expect((await swipe(0, -120)).scrolled).toBeGreaterThan(50);

      await page.waitForTimeout(2500);
      const before = await cards.evaluate((element) => element.getBoundingClientRect().left);
      await page.waitForTimeout(500);
      expect(await cards.evaluate((element) => element.getBoundingClientRect().left)).not.toBe(before);
    }
  });

  test("swiping the mockup scrolls the page until something is selected", async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem("me_gesture_guide_seen", "1"));
    await mockWrites(page);
    await reachCheckout(page, { stopBeforeCart: true });
    const mockup = page.getByLabel("Product mockup preview").first();
    const chip = page.getByRole("group", { name: "Choose what to move or resize" }).getByRole("button").first();
    await expect(chip).toBeVisible();
    const cdp = await page.context().newCDPSession(page);
    const swipe = async () => {
      await mockup.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForTimeout(500);
      const box = (await mockup.boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height * 0.45;
      const before = await page.evaluate(() => window.scrollY);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      for (let step = 1; step <= 12; step += 1) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - step * 10 }] });
        await page.waitForTimeout(16);
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(500);
      return (await page.evaluate(() => window.scrollY)) - before;
    };

    expect(await swipe()).toBeGreaterThan(50);
    await expect(chip).toHaveAttribute("aria-pressed", "false");
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(Math.abs(await swipe())).toBeLessThan(5);
    await chip.click();
    expect(await swipe()).toBeGreaterThan(50);

    if (process.env.LAYOUT_SHOTS) {
      await page.getByRole("region", { name: "Design each side" }).screenshot({ path: `${process.env.LAYOUT_SHOTS}/layout.png` });
      await page.getByRole("button", { name: "Edit back" }).click();
      await page.getByRole("button", { name: /^Second car, large/ }).click();
      await page.getByRole("region", { name: "Second car" }).screenshot({ path: `${process.env.LAYOUT_SHOTS}/second.png` });
    }
  });
});

for (const { twoCars, canada } of [
  { twoCars: false, canada: false },
  { twoCars: true, canada: false },
  { twoCars: false, canada: true },
]) {
test(`${twoCars ? "two cars" : "one car"}${canada ? " to Canada" : ""} → cart → Stripe test checkout → webhook → admin`, async ({ page }) => {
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
      if (canada) {
        await page.getByLabel("Ship to").selectOption("CA");
        await expect(express).toHaveCount(0);
      }
      await page.getByRole("button", { name: "PAY SECURELY" }).click();
      await expect.poll(() => checkoutBody.orderId ?? checkoutBody.error ?? null).not.toBeNull();
      expect(checkoutBody.error ?? null).toBeNull();
      orderId = checkoutBody.orderId ?? null;
      expect(checkoutBody.url ?? "").toMatch(/^https:\/\/checkout\.stripe\.com\//);
    });

    let sessionId = "";
    await test.step("pay with a Stripe test card", async () => {
      await payOnStripe(page, customerEmail, canada ? CANADA_ADDRESS : US_ADDRESS);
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
        .select("id, status, customer_email, printify_order_id, shipping_method, amount_shipping, shipping_address")
        .eq("id", orderId!)
        .single();
      expect(error).toBeNull();
      expect(
        order?.printify_order_id ?? null,
        `A real Printify order ${order?.printify_order_id} was created. Cancel it in Printify.`
      ).toBeNull();
      expect(order?.status).toBe("paid");
      expect(order?.customer_email).toBe(customerEmail);
      expect(order?.shipping_method).toBe(canada ? "standard" : "express");
      expect(order?.amount_shipping).toBe(canada ? 999 : 1299);
      expect(order?.shipping_address).toMatchObject({ country: canada ? "CA" : "US" });

      const { data: dryRuns } = await supabase
        .from("order_events")
        .select("data")
        .eq("order_id", orderId!)
        .eq("type", "printify_dry_run");
      const shippingMethods = (dryRuns ?? []).map(
        (event) => (event.data as { payload?: { shippingMethod?: number } } | null)?.payload?.shippingMethod
      );
      expect(shippingMethods).toContain(canada ? 1 : 3);

      const { data: items } = await supabase
        .from("order_items")
        .select("front_artwork_url, back_artwork_url, customization")
        .eq("order_id", orderId!);
      const lineItems = (dryRuns ?? []).flatMap(
        (event) =>
          (event.data as { payload?: { lineItems?: { print_areas?: Record<string, unknown> }[] } } | null)?.payload
            ?.lineItems ?? []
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
      await page.getByRole("button", {name:"Set up authenticator"}).click();
      const secret = await page.locator("form code").innerText();
      if (Date.now() % 30000 > 26000) await page.waitForTimeout(4200);
      await page.getByLabel("Six-digit code").fill(authenticatorCode(secret));
      await page.waitForURL(`**/admin/orders/${orderId}`, { timeout: 30_000 });
      await expect(page.getByText(orderId!.slice(0, 8), { exact: false }).first()).toBeVisible();
      await expect(page.getByText(/paid/i).first()).toBeVisible();
      await expect(page.getByText(canada ? "Standard shipping" : "Express shipping").first()).toBeVisible();
    });
  } finally {
    await cleanUp(supabase, { orderId, customerEmail, adminId, eventIds, uploads });
  }
});
}
