# Smoke test

`npm run test:smoke` runs one Playwright test against a local production build:

1. Product page → upload a car photo → AI illustration. `/api/generate` is mocked in the browser, so fal.ai is never called.
2. Add to cart → checkout → Stripe **test-mode** hosted Checkout, paid with card 4242 4242 4242 4242.
3. The test fetches the paid session from Stripe and posts a `checkout.session.completed` event, signed with its own local secret, to `/api/webhooks/stripe`.
4. It checks that the order is `paid`, has a `printify_dry_run` event and no Printify order id.
5. It signs in to `/admin` as a temporary admin user and opens the order.

The paid flow runs twice: once with one car and once with a small front car and a large back car. The second run checks that the dry-run payload has both front and back print areas and that the second-side fee is saved. The payload is attached to the test result as `printify-line-items`.

Four more tests mock every write, so they need no Stripe payment: one car, two cars on the T-shirt and the hoodie, and a two-car design after a reload, a swap and a return to one car. Run only those with `npx playwright test -g "mocked writes|survives"`.

Then it deletes everything it created: the order, customer, marketing rows, Stripe event rows, uploaded print files and the temporary admin user.

`first-order-popup.spec.ts` checks at phone and desktop widths that the 10% popup stays away during a design and opens later. It mocks generation and the offer check, and sends no sign-ups. Run it with `npx playwright test e2e/first-order-popup.spec.ts`.

## Before you run it

- Run `npm run build` first. The test starts `next start` on port 3100. It does not build.
- Put a Stripe **test** key (`sk_test_...`) in `.env`. With any other key the server refuses to start.
- Google Chrome must be installed (the test uses `channel: "chrome"`). To use Playwright's bundled Chromium instead, run `npx playwright install chromium` and set `SMOKE_BROWSER_CHANNEL=chromium`.

## Safety

- The server runs with `PRINTIFY_DRY_RUN=true` and `PRINTIFY_API_BASE_URL` pointing at a local stub (`e2e/printifyStub.mjs`). Only the read-only product lookup is answered, and the test fails if anything else reaches the stub.
- The order email goes to Resend's test inbox, `delivered+smoke-<run>@resend.dev`.
- Stripe test mode also sends checkout events to any webhook endpoint registered on the test account, such as `motorelement.vercel.app`. That deployment uses the same database and will process the smoke order too. The test refuses to pay while such an endpoint is enabled, unless you set `SMOKE_REMOTE_WEBHOOKS_DRY_RUN=true` to confirm that the deployment has `PRINTIFY_DRY_RUN=true`.

## Options

- `SMOKE_HEADED=true`: watch the browser.
- `SMOKE_PORT`, `SMOKE_PRINTIFY_STUB_PORT`: change the ports (default 3100 and 4010).
