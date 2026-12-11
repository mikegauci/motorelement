import { defineConfig } from "@playwright/test";
import { loadEnvConfig } from "@next/env";
import { SMOKE } from "./e2e/smokeConfig";

loadEnvConfig(process.cwd());

const stripeTestKey = (process.env.STRIPE_SECRET_KEY?.trim() ?? "").startsWith("sk_test_");
const refuseToStart =
  'node -e "console.error(\'The smoke test needs a Stripe test key (sk_test_...) in STRIPE_SECRET_KEY.\');process.exit(1)"';

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 4 * 60 * 1000,
  expect: { timeout: 20 * 1000 },
  reporter: [["list"]],
  use: {
    baseURL: SMOKE.baseUrl,
    channel: process.env.SMOKE_BROWSER_CHANNEL || "chrome",
    headless: process.env.SMOKE_HEADED !== "true",
    viewport: { width: 1280, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "node e2e/printifyStub.mjs",
      url: `${SMOKE.printifyStubUrl}/health`,
      reuseExistingServer: false,
      timeout: 15 * 1000,
    },
    {
      command: stripeTestKey ? `npx next start -p ${SMOKE.port}` : refuseToStart,
      url: SMOKE.baseUrl,
      reuseExistingServer: false,
      timeout: 120 * 1000,
      env: {
        PRINTIFY_DRY_RUN: "true",
        PRINTIFY_API_BASE_URL: `${SMOKE.printifyStubUrl}/v1`,
        STRIPE_WEBHOOK_SECRET: SMOKE.webhookSecret,
        ENV_VALIDATION: "warn",
      },
    },
  ],
});
