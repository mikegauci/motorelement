import { expect, test, type Page } from "@playwright/test";
import { SMOKE } from "./smokeConfig";
import { fixtureDataUrl } from "./support";

const CAR_PHOTO = "public/images/gallery/builds/supra-before-1.jpg";
const ILLUSTRATION = "public/images/gallery/builds/supra-after.jpg";
const NOTES = "Notes for your illustration (optional)";

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
  test.describe(`first-order popup at ${viewport.width}px`, () => {
    test.use({ viewport, actionTimeout: 15_000 });

    let finished = false;
    let releaseCheck: (() => void) | null = null;

    const popup = (page: Page) => page.getByRole("dialog", { name: /off your order/ });
    const exitIntent = (page: Page) =>
      page.evaluate(() => {
        document.dispatchEvent(new MouseEvent("mouseout", { clientY: 0, relatedTarget: null }));
      });
    const flags = (page: Page) =>
      page.evaluate(() => [localStorage.getItem("me_first_order"), sessionStorage.getItem("me_first_order_skip")]);

    async function expectHeldBack(page: Page) {
      await exitIntent(page);
      await page.clock.fastForward(20_000);
      await expect(popup(page)).toHaveCount(0);
      expect(await flags(page)).toEqual([null, null]);
    }

    async function openProduct(page: Page, { consent = true, slowCheck = false } = {}) {
      finished = false;
      releaseCheck = null;
      await page.clock.install();
      if (consent) {
        await page.context().addCookies([{ name: "me_consent", value: "rejected", url: SMOKE.baseUrl }]);
      }
      await page.route("**/api/**", (route) =>
        route.request().method() === "GET" ? route.fallback() : route.fulfill({ status: 503, json: {} })
      );
      await page.route("**/api/first-order", async (route) => {
        if (route.request().method() !== "GET") return route.abort();
        if (slowCheck) await new Promise<void>((resolve) => (releaseCheck = resolve));
        return route.fulfill({ json: { eligible: true } });
      });
      await page.route("**/api/generate", (route) => {
        const { action } = route.request().postDataJSON() as { action?: string };
        const job = { requestId: "popup-request", endpointId: "openai/gpt-image-2/edit" };
        if (action === "submit") return route.fulfill({ json: { ...job, status: "IN_QUEUE" } });
        if (!finished) return route.fulfill({ json: { ...job, status: "IN_PROGRESS" } });
        return route.fulfill({
          json: { ...job, status: "COMPLETED", url: fixtureDataUrl(ILLUSTRATION, "image/jpeg"), supabase: null },
        });
      });
      await page.route("**/api/approve-transparent", (route) => route.fulfill({ path: ILLUSTRATION }));
      await page.goto(`/product/${SMOKE.productSlug}`);
      await expect(page.getByLabel(NOTES)).toBeVisible();
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 5000));
      await page.waitForLoadState("networkidle");
    }

    test("opens for someone only looking, even after choosing a size", async ({ page }) => {
      await openProduct(page);
      await page.getByRole("button", { name: "M", exact: true }).click();
      await page.clock.fastForward(16_000);
      await expect(popup(page)).toBeVisible();
    });

    test("stays away once the photo picker opens, even if nothing is chosen", async ({ page }) => {
      await openProduct(page);
      const chooser = page.waitForEvent("filechooser");
      await page.getByText("Upload a photo of your car", { exact: true }).click();
      await chooser;
      await expectHeldBack(page);
    });

    test("stays away once someone is in the notes", async ({ page }) => {
      await openProduct(page);
      await page.getByLabel(NOTES).fill("Bronze wheels");
      await expectHeldBack(page);
    });

    test("stays away when a design starts during the eligibility check", async ({ page }) => {
      await openProduct(page, { slowCheck: true });
      await page.clock.fastForward(16_000);
      await expect.poll(() => releaseCheck !== null).toBe(true);
      await page.getByLabel(NOTES).focus();
      releaseCheck?.();
      await expectHeldBack(page);
    });

    test("closing the cookie banner during a design does not open it", async ({ page }) => {
      await openProduct(page, { consent: false });
      await page.clock.fastForward(16_000);
      await page.locator("#car-photo-input").setInputFiles(CAR_PHOTO);
      await page.getByRole("button", { name: "Close and accept cookies" }).click();
      await expectHeldBack(page);
    });

    test("stays away through artwork and editing, survives a reload, then opens on a calm page", async ({ page }) => {
      await openProduct(page);
      await page.clock.resume();
      await page.locator("#car-photo-input").setInputFiles(CAR_PHOTO);
      await expect(page.getByAltText("Car preview")).toBeVisible();
      await expectHeldBack(page);

      await page.getByRole("button", { name: /Instant illustration/i }).click();
      await expectHeldBack(page);

      finished = true;
      await page.clock.fastForward(3000);
      await expect(page.getByRole("button", { name: /^Add to cart · / }).first()).toBeEnabled({ timeout: 60_000 });
      await expectHeldBack(page);

      await page.clock.fastForward(1000);
      await page.reload();
      await expect(page.getByRole("button", { name: /^Add to cart · / }).first()).toBeEnabled({ timeout: 60_000 });
      await expectHeldBack(page);

      await page.locator('header a[href="/"]').first().click();
      await page.waitForURL(`${SMOKE.baseUrl}/`);
      await expect(page.getByLabel(NOTES)).toHaveCount(0);
      await page.clock.fastForward(2000);
      await expect(popup(page)).toHaveCount(0);
      await page.clock.fastForward(4000);
      await expect(popup(page)).toBeVisible();
      await page.screenshot({ path: test.info().outputPath("offer-after-design.png") });
    });
  });
}
