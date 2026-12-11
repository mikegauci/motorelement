# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm run dev` — start Next.js dev server (port 3000)
- `npm run build` — production build
- `npm run lint` — ESLint via `next lint` (config: `next/core-web-vitals` + `next/typescript`)
- `npm run knip` — detect unused files / exports / deps (`knip@^6`)
- `npm run test:smoke` — Playwright smoke test (generate with fal mocked → cart → Stripe test checkout → signed webhook → admin). Needs a prior `npm run build` and a `sk_test_` key in `.env`. Runs `next start` on port 3100 with `PRINTIFY_DRY_RUN=true` and a local Printify stub, and deletes everything it creates. See `e2e/README.md`.

## Required environment variables

See `.env.example`. [lib/env.ts](lib/env.ts) checks them at build (from `next.config.mjs`) and at server start (`instrumentation.ts`). A Vercel production build fails when a required one is missing or malformed; Preview builds and local dev only warn. `ENV_VALIDATION=strict|warn` overrides that.

Required:

- **Supabase**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server-only, used by `lib/supabase/storage.ts#getServiceClient`). `SUPABASE_SECRET_KEY` is accepted as an alias.
- **Stripe**: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`. A live key outside Vercel production is reported.
- **fal.ai**: `FAL_API_KEY` (image generation in `app/api/generate` + `lib/api/fal.ts`)
- **Printify**: `PRINTIFY_API_KEY`, `PRINTIFY_SHOP_ID`
- **Resend**: `RESEND_API_KEY`
- **Schedules / marketing**: `CRON_SECRET`, `MARKETING_UNSUBSCRIBE_SECRET` (32+ chars)

Optional: `PRINTIFY_DRY_RUN`, `PRINTIFY_WEBHOOK_SECRET`, `PRINTIFY_ETSY_SHOP_ID`, `PRINTIFY_API_BASE_URL`, `RESEND_SIGNUP_SEGMENT_ID`, `DESIGNER_EMAIL`, `ADMIN_ALERT_EMAIL`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `CONTACT_EMAIL`, `IP_HASH_SALT`, `MARKETING_POSTAL_ADDRESS`, `SITE_URL`, `NEXT_PUBLIC_SITE_URL`, `ETSY_API_KEY`, `ETSY_SHARED_SECRET`, `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`, `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID`.

## Observability

- **Errors**: PostHog. Browser errors via `posthog-js` ([lib/observability/client.ts](lib/observability/client.ts)), started from `components/shared/Observability.tsx`. Before cookie consent it runs in memory only, with no replay. Server errors go through `captureServerError(error, area, context)` in [lib/observability/server.ts](lib/observability/server.ts). Next 14 has no global server error hook, so critical routes are wrapped with `withErrorCapture` and caught failures call `captureServerError` with an `area` tag (`generate`, `checkout`, `stripe_webhook`, `printify_webhook`, `printify_submit`, `resend`, `marketing_cron`, `middleware`). Everything passes through `lib/observability/scrub.ts`, which redacts emails, names, addresses and URL tokens. With no `NEXT_PUBLIC_POSTHOG_KEY`, all of this is a no-op.
- **Analytics**: Vercel Analytics + Speed Insights, rendered only when `me_consent=accepted`. Query strings are stripped.
- **Source maps**: uploaded to PostHog by `@posthog/nextjs-config` only when `POSTHOG_PERSONAL_API_KEY` and `POSTHOG_PROJECT_ID` are set, then deleted from the build output.

## Architecture

This is a **Next.js 14 App Router** TypeScript app for selling AI-customized car-enthusiast apparel. Three integrations carry the product flow: **fal.ai** generates artwork, **Stripe** collects payment, **Printify** fulfills the physical merch. **Supabase** is the system of record for auth, generated-image storage, products, customers, orders, and illustrations.

Path alias: `@/*` → repo root (set in [tsconfig.json](tsconfig.json)).

### Route groups

`app/` uses two Next.js route groups whose folder names do **not** appear in URLs:

- `app/(shop)/` — public storefront + signed-in `/account`. Includes `/product/[slug]`, `/cart`, `/checkout`, `/order-confirmation`, `/login`.
- `app/(admin)/admin/` — internal admin pages (dashboard, customers, orders, products, illustrations).

[middleware.ts](middleware.ts) gates `/admin/*` and `/account/*` behind a Supabase session; unauthenticated users are redirected to `/login`. The matcher excludes `_next/static`, `_next/image`, and `favicon.ico`.

### Supabase clients — three flavors, do not mix

- [lib/supabase/client.ts](lib/supabase/client.ts) — browser (`createBrowserClient`). Anon key. Use in `'use client'` components.
- [lib/supabase/server.ts](lib/supabase/server.ts) — RSC / route-handler (`createServerClient` + cookies). Anon key + user session. The `setAll` swallow is intentional — read-only cookie stores in Server Components are refreshed by middleware instead.
- [lib/supabase/storage.ts](lib/supabase/storage.ts) `getServiceClient()` — service-role key, **server-only**, bypasses RLS. Used by image-persistence helpers and webhooks. Never import into a client component.

`lib/supabase/queries/` holds typed DB query helpers per table (customers, illustrations, metrics, orders, products).

### Customizer / generation flow

The customer journey on a product page ([components/shop/customizer/ProductCustomizer.tsx](components/shop/customizer/ProductCustomizer.tsx)) is a multi-step state machine driven by [CustomizerContext](components/shop/customizer/CustomizerContext.tsx):

1. **Vehicle input** → uploaded car photo + customer notes posted to `POST /api/generate` (`action: 'submit'`).
2. **fal.ai job** — `app/api/generate/route.ts` uploads the photo and a fixed style reference (`public/style-reference/style-reference.png`) to fal, queues the model (`openai/gpt-image-2/edit` for cars, `fal-ai/nano-banana-2*` for backgrounds, `fal-ai/gemini-3-pro-image-preview/edit` for tweaks), and polls via `action: 'status'`. The same route handles background generation (`mode: 'background'`) and iterative tweaks (`tweakImageUrl` / `backgroundTweakImageUrl`).
3. **Persistence** — when a job completes, `lib/customizer/persistGeneratedToSupabase.ts` downloads the fal-hosted image and writes it to the `car-images` or `backgrounds` Supabase bucket, inserting a row in `generated_car_images` / `generated_backgrounds`. Failures are logged but do not break the response.
4. **Composite editing** — `CompositeEditor`, `TextLayerEditor`, `BackgroundPresets`, `WhiteGapEraser` etc. let the user position artwork + text on the t-shirt. The hook `useCompositeCanvas` rasterizes the layers; `lib/customizer/persistArtworkToSupabase.ts` and `persistCustomBackground.ts` save the final assets. Live Mockup (`MockupPreview`) overlays the design on a blank garment; the Preview modal opens a larger view.
5. **Cart & checkout** — `useCart` (a hook backed by `CartProvider`) holds items; `POST /api/checkout` builds a Stripe Checkout Session via `lib/stripe/helpers.ts#createCheckoutSession`, attaching the artwork URLs (front/back) in metadata.
6. **Fulfillment** — Stripe redirects to `/order-confirmation`, which reads the order from Supabase by `stripe_session_id` and shows paid HQ downloads. The `app/api/webhooks/stripe/route.ts` webhook is idempotent on `event.id` (`stripe_events`), marks the pending order paid, upserts the customer, writes `order_events`, then calls `lib/orders/fulfillOrder.ts`: AI-only orders go to Printify via `lib/printify/submitOrder.ts`; orders with designer items go to `awaiting_artwork` and email the designer brief. Printify failures set `fulfillment_failed` and send an admin alert. `PRINTIFY_DRY_RUN=true` logs the payload instead of creating a Printify order. `app/api/webhooks/printify/route.ts` receives shipping/status updates back from Printify.

### Printify integration

[lib/printify/client.ts](lib/printify/client.ts) is the only place that talks to `https://api.printify.com/v1` — it injects auth headers, throws on non-2xx, and provides `shopPath()` to scope to the configured shop. All other Printify helpers (`helpers.ts`, `variants.ts`, `uploads.ts`) go through `printifyFetch`.

### Images / Next image config

[next.config.mjs](next.config.mjs) only whitelists three remote-image hosts: Supabase public storage, `images.printify.com`, and `images-api.printify.com`. New external image sources must be added there or `<Image>` will reject them.

## Conventions

- **No code comments by default** — enforced by [.cursor/rules/no-comments.mdc](.cursor/rules/no-comments.mdc). Don't add `//`, `/* */`, or `/** */` blocks unless the user explicitly asks. Use clear naming instead.
- The codebase mixes single and double quotes / with-and-without semicolons across files — match the surrounding file's style rather than imposing a project-wide preference.
- Server-only modules (anything using `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `PRINTIFY_API_KEY`, `FAL_API_KEY`) must never be imported from a `'use client'` component or its transitive deps.
