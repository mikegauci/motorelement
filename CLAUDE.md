# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm run dev` — start Next.js dev server (port 3000)
- `npm run build` — production build
- `npm run lint` — ESLint via `next lint` (config: `next/core-web-vitals` + `next/typescript`)
- `npm run knip` — detect unused files / exports / deps (`knip@^6`)
- `npm run test:gift-cards` — gift card balance, purchase, delivery, spending, refund and dispute tests on a disposable local PostgreSQL (starts its own cluster, or uses a local `PGHOST`)
- `npm run test:referrals` — refer a friend tests: claiming, checkout, credit release, refunds, limits, review and emails, on the same kind of disposable database
- `npm run test:marketing` — marketing consent tests: win-back and abandoned checkout emails, when queueing and sending, and that customers never see a print file as an item picture, on the same kind of disposable database
- `npm run test:creators` — creator programme tests: applying, approving, links, checkout, attribution, commission, refunds, payouts, PayPal changes, erasing, and who can open the dashboard, on the same kind of disposable database
- `npm run test:gift-reminders` — gift reminder tests: holiday dates, confirming, sending, editing, stopping, limits and cleanup, on the same kind of disposable database
- `npm run test:analytics` — cookie choice tests: when Google Analytics starts, stops and clears its cookies, and what closing the banner means
- `npm run test:popup` — first-order popup timing tests: held back during a design, exit intent, cookie choices, the eligibility check, and when it opens later
- `npm run test:generation` — failed generation tests: what staff and customers are told, and the once-a-day empty balance email
- `npm run test:cars` — car page tests: draft privacy, publish rules, staff-only actions, slugs, images, layout, the five-car rule for links and counting orders by car, on the same kind of disposable database
- `npm run test:cutout` — car cut-out tests: which boxed-in white gaps are cleared, and that windows and white cars are left alone
- `npm run test:tilt` — car tilt tests: reading the auto-level answer, ignoring unsure or extreme ones, limits, and the size of a turned car
- `npm run test:corner` — Customer's Corner tests: who can read a listing, the off switch, which orders can be listed, take-downs after refunds and anonymising, previews, prices, staff actions, listing fees, owner links, commission, payouts, store credit and the Google feed, on the same kind of disposable database
- `npm run test:shared-designs` — share my artwork tests: making, viewing, counting and removing links, sharing from orders, the account and the review email, the friend offer, rate limits, staff rules, order links, anonymising and cleanup, on the same kind of disposable database
- `npm run test:smoke` — Playwright smoke test (generate with fal mocked → cart → Stripe test checkout → signed webhook → admin). Needs a prior `npm run build` and a `sk_test_` key in `.env`. Runs `next start` on port 3100 with `PRINTIFY_DRY_RUN=true` and a local Printify stub, and deletes everything it creates. See `e2e/README.md`.

## Required environment variables

See `.env.example`. [lib/env.ts](lib/env.ts) checks them at build (from `next.config.mjs`) and at server start (`instrumentation.ts`). A Vercel production build fails when a required one is missing or malformed; Preview builds and local dev only warn. `ENV_VALIDATION=strict|warn` overrides that.

Required:

- **Supabase**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server-only, used by `lib/supabase/storage.ts#getServiceClient`). `SUPABASE_SECRET_KEY` is accepted as an alias.
- **Stripe**: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`. A live key outside Vercel production is reported.
- **fal.ai**: `FAL_API_KEY` (image generation in `app/api/generate` + `lib/api/fal.ts`)
- **Printify**: `PRINTIFY_API_KEY`, `PRINTIFY_SHOP_ID`
- **Resend**: `RESEND_API_KEY`
- **Gift cards**: `GIFT_CARD_SECRET` (32+ chars, the same value everywhere that shares the database)
- **Schedules / marketing**: `CRON_SECRET`, `MARKETING_UNSUBSCRIBE_SECRET` (32+ chars)

Optional: `PRINTIFY_DRY_RUN`, `PRINTIFY_WEBHOOK_SECRET`, `PRINTIFY_ETSY_SHOP_ID`, `PRINTIFY_API_BASE_URL`, `RESEND_SIGNUP_SEGMENT_ID`, `DESIGNER_EMAIL`, `ADMIN_ALERT_EMAIL`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `CONTACT_EMAIL`, `IP_HASH_SALT`, `MARKETING_POSTAL_ADDRESS`, `SITE_URL`, `NEXT_PUBLIC_SITE_URL`, `ETSY_API_KEY`, `ETSY_SHARED_SECRET`, `ETSY_SHOP_ID`, `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`, `POSTHOG_PERSONAL_API_KEY`, `POSTHOG_PROJECT_ID`, `POSTHOG_API_HOST`.

## Observability

- **Errors**: PostHog. Browser errors via `posthog-js` ([lib/observability/client.ts](lib/observability/client.ts)), started from `components/shared/Observability.tsx`. Browser traffic goes through the `/m-relay` rewrite in `next.config.mjs` (excluded from middleware) so ad blockers don't drop it. Before cookie consent it runs in memory only (no cookies) but still records masked replays; only an explicit Reject turns replay off. `skipTrailingSlashRedirect` is on for the relay, so middleware does the trailing-slash 308 instead. Server errors go through `captureServerError(error, area, context)` in [lib/observability/server.ts](lib/observability/server.ts). Next 14 has no global server error hook, so critical routes are wrapped with `withErrorCapture` and caught failures call `captureServerError` with an `area` tag (`generate`, `checkout`, `stripe_webhook`, `printify_webhook`, `printify_submit`, `resend`, `marketing_cron`, `order_costs`, `weekly_summary`, `etsy_reviews`, `gift_cards`, `referrals`, `gift_reminders`, `creators`, `shared_designs`, `customers_corner`, `middleware`). Everything passes through `lib/observability/scrub.ts`, which redacts emails, names, addresses and URL tokens. With no `NEXT_PUBLIC_POSTHOG_KEY`, all of this is a no-op.
- **Analytics**: Vercel Analytics + Speed Insights, rendered only when `me_consent=accepted`. Query strings are stripped.
- **Google Analytics** ([lib/analytics/ga.ts](lib/analytics/ga.ts)) starts on the first page with its cookies on, before any choice, for every visitor. Closing the cookie banner counts as Accept, but closing a banner reopened from "Cookie settings" keeps the earlier choice. Reject stops it at once, deletes the `_ga` cookies and keeps it from loading. `syncGoogleAnalytics` decides this in one place, and also keeps it off in admin, staff browsers and private pages. Ad features stay off. Keep the banner text and the privacy policy in step with these rules.
- **Visitor analytics**: `Observability` sends a PostHog `$pageview` on each storefront route change (not `/admin`) and a `page_ping` every minute while the tab is visible. A browser that opens `/admin` is marked internal (`localStorage.me_internal`) and sends no PostHog events, GA4 events or Vercel Analytics page views after that, on any page. Errors are still captured. Visitors without consent are tracked in memory only. GA4 events from `lib/analytics/ga.ts#trackEvent` (`view_item`, `generate_artwork`, `add_to_cart`, `begin_checkout`, `purchase`) are also sent to PostHog. Checkout passes the PostHog distinct id into Stripe metadata (`analyticsId`), and the Stripe webhook sends `order_paid` under it. `/admin/analytics` and the dashboard's live card read PostHog with HogQL in [lib/analytics/visitors.ts](lib/analytics/visitors.ts), filtered to the `siteUrl()` host, and need `POSTHOG_PERSONAL_API_KEY` (Query read) and `POSTHOG_PROJECT_ID`. The API host comes from `POSTHOG_API_HOST`, or from `NEXT_PUBLIC_POSTHOG_HOST` with `.i.` removed.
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
   When fal refuses a job, `lib/generation/providerError.ts` picks the message: staff see fal's reason, customers a plain one without the provider's name. An empty fal balance also emails `ADMIN_ALERT_EMAIL`, at most once a day.
3. **Persistence** — when a job completes, `lib/customizer/persistGeneratedToSupabase.ts` downloads the fal-hosted image and writes it to the `car-images` or `backgrounds` Supabase bucket, inserting a row in `generated_car_images` / `generated_backgrounds`. Failures are logged but do not break the response.
4. **Composite editing** — `CompositeEditor`, `TextLayerEditor`, `BackgroundPresets` etc. let the user position artwork + text on the t-shirt. The hook `useCompositeCanvas` rasterizes the layers; `lib/customizer/persistArtworkToSupabase.ts` and `persistCustomBackground.ts` save the final assets. Live Mockup (`MockupPreview`) overlays the design on a blank garment; the Preview modal opens a larger view.
5. **Cart & checkout** — `useCart` (a hook backed by `CartProvider`) holds items; `POST /api/checkout` builds a Stripe Checkout Session via `lib/stripe/helpers.ts#createCheckoutSession`, attaching the artwork URLs (front/back) in metadata.
6. **Fulfillment** — Stripe redirects to `/order-confirmation`, which reads the order from Supabase by `stripe_session_id` and shows paid HQ downloads. The `app/api/webhooks/stripe/route.ts` webhook is idempotent on `event.id` (`stripe_events`), marks the pending order paid, upserts the customer, writes `order_events`, then calls `lib/orders/fulfillOrder.ts`: AI-only orders go to Printify via `lib/printify/submitOrder.ts`; orders with designer items go to `awaiting_artwork` and email the designer brief. Printify failures set `fulfillment_failed` and send an admin alert. `PRINTIFY_DRY_RUN=true` logs the payload instead of creating a Printify order. `app/api/webhooks/printify/route.ts` receives shipping/status updates back from Printify.

### Front, back, flags and badges

`SideDesigner.tsx` asks which side the car goes on and has a Front/Back switch, for AI designs and designer orders. Each side lists what is on it, with "+" buttons for what can be added.

- **Side being edited**: `mockupViewSide` is both the side being edited and the side the preview shows. Don't add a second state for it.
- **Limits**: one logo or badge and any number of texts on each side, with one or two cars. `sideLogos` holds a logo per side and each `TextLayer` has a `side`. `sides` in `ProductCustomizer` (built by `contentBySide` in `customizer/sideContent.ts`) is the only place that says what is on each side. Front-only products show the back's items on the front when the front has none.
- **Stacking**: text in the logo's corner sits centered under it. `layoutCornerItems` in `customizer/helpers.ts` works out the positions for the preview, print files, phone gestures and the small chest car. New text snaps under the logo only on the side without the large car; elsewhere there is an "Under the logo" button. Each item can still be moved or resized alone.
- **Corners**: the small car, logo and corner texts can each use any of the four corners (badges only the top two), from the swatches, the preview's buttons or by dragging. Moving an item into the small car's corner swaps them (`makeRoomInCorner`). `layoutCornerItems` shrinks items that would touch another corner or the small car, so nothing overlaps in the preview or the print. `useChestLayer` draws the small car's side while it is being edited.
- **Print area**: on t-shirts and hoodies corner items sit 1.2% from the edge of Printify's real print area (`cornerEdgeInset`). `getCornerPrintZone` is that area: on the hoodie front it is wider than the zone the large car uses. The t-shirt and hoodie back zones in the preview are drawn about 6% larger than true size, at the owner's request. The print files are not affected.
- **Designer orders** use the same screen, with a placeholder (`resolveDesignerPlaceholderUrl`) standing in for each car. A second car needs only a photo. The order keeps `designerLayout` (`lib/shop/designerLayout.ts`): texts, logo and a layout picture for each side, plus the second car. The designer email and admin order page both list it with `designerSideLines`. Older carts and orders have `requestedText`, `textPlacement` and `cornerImage*` instead and must keep working. A designer bundle item carries only the large car's side (`largeCarDesign`).
- **Tilt**: each car has its own angle (`useCarTilt`), from -45 to 45 degrees. The first time a car's tags load, the angle the tagging call suggests is used; after that only the customer changes it, and redraws keep it. An unsure answer, or a car tagged before tilt existed, stays at 0. Turning is done on the canvas by `drawCar` in `customizer/carDrawing.ts`, for the preview and every print file, and never by generating a new picture. Use `getCarCrop` and `drawCar` wherever a car is drawn. Designer orders are never turned. On phones the angle is set by dragging the red dot on the selected car (`parts/TiltHandle.tsx`), not with a slider, at the owner's request.
- **Moving the car** swaps both sides, so the price stays the same. `lib/shop/oppositeSide.ts` decides the second side fee.
- **Backgrounds, flags and badges** (`BackgroundPresets.tsx`, lists in `customizer/constants.ts`, files in `public/presets/flags` and `badges`) go behind the car. Small badges are in `LogoPanel.tsx` with the logos. Badges are white on dark garments and black on white or grey, and only use the two top corners (`allowedImageCorner`). On phones they can be dragged and resized in the live mockup and the Preview window.
- **Suggestions**: `suggestedEmblems` in `lib/shop/recommendations.ts` picks the flag and badge from the `make` in the car tags. Cars tagged before `make` existed fall back to their origin. Run `npm run check:backgrounds` after changing it.

### Printify integration

[lib/printify/client.ts](lib/printify/client.ts) is the only place that talks to `https://api.printify.com/v1` — it injects auth headers, throws on non-2xx, and provides `shopPath()` to scope to the configured shop. All other Printify helpers (`helpers.ts`, `variants.ts`) go through `printifyFetch`.

### Reviews, marketing and Etsy import

- **Scheduled jobs** are in [vercel.json](vercel.json) under `schedules`: `marketing-emails` runs every 15 minutes at `/api/cron/marketing-emails` (it sends due gift card emails and releases abandoned gift card holds first, settles referrals, creator commission and design owner commission that a missed webhook left behind, sends the monthly creator and design owner payout lists, sends due gift reminders, and deletes leftover shared pictures and Customer's Corner previews), `supabase-heartbeat` runs daily at `/api/cron/heartbeat`, `order-costs` runs every 6 hours at `/api/cron/order-costs`, and `weekly-summary` runs on Mondays at 07:00 UTC at `/api/cron/weekly-summary`. All need `CRON_SECRET`.
- **Order costs and profit**: `lib/orders/syncCosts.ts` stores the actual Stripe fee, Printify cost and shipping, and Etsy revenue and fees (converted to USD with ECB rates) on `orders`, in US cents. `lib/orders/profit.ts` is the only place that calculates profit. Etsy covers only orders entered in Studio, and cancelled Etsy orders count as zero because they can be entered again.
- **Item pictures for customers**: `lib/orders/itemImage.ts` is the only place that picks them, for the account, order tracking, the review page and customer emails. It uses the preview, then the product photo, then nothing. Never fall back to `frontArtworkUrl` or `backArtworkUrl`: they are the full-size print files.
- **Shop owner emails**: every paid order (`lib/email/sendNewOrderAlert.ts`) and the weekly summary go to `ADMIN_ALERT_EMAIL`. Without it neither is sent.
- **Marketing** lives in `lib/marketing/`: `queue.ts` builds and sends the lifecycle emails, `suppression.ts` honours unsubscribes, and `unsubscribeToken.ts` / `orderLinks.ts` (the review and "Show it off" links) sign links with `MARKETING_UNSUBSCRIBE_SECRET` (32+ chars). If that secret is missing, marketing sends pause and an error is captured under `marketing_cron`. The win-back, the referral invite and the second abandoned checkout email go only to people with `customers.marketing_consent`, set by the checkout box or the first-order popup, and this is checked when queueing and again when sending. An unpaid checkout has no consent on the customer yet, so there the box on the order (`orders.marketing_opt_in`) counts too. The first abandoned checkout email, the saved design reminder and the review request need no consent but stop after an unsubscribe. Keep the privacy policy in step with these rules.
- **First-order popup**: `lib/conversion/offerTiming.ts` is the only place that decides when it opens. `useDesignActivity` in `ProductPage` marks a design as started when a photo picker or text field in the customizer is used, or when a design is restored, until the customer leaves the page. The popup then waits, without counting as dismissed, and opens 5 seconds after they reach a page that isn't excluded.
- **Reviews** live in `lib/reviews/` and the `/review` page. Customers review from a signed `?t=` link (`app/api/reviews`), can attach photos (`app/api/reviews/[id]/photo`), and `reviewReward.ts` issues a promotion code as the reward.
- **Etsy import** is in `lib/etsy/` (`reviews.ts`, `reviewPhotos.ts`, `orders.ts`) with the admin routes in `app/api/admin/etsy/*` (connect, OAuth callback, orders). An admin connects the shop and runs the import. It stays inactive until `ETSY_API_KEY` and `ETSY_SHARED_SECRET` are set.

### Gift cards and store credit

`gift_cards`, `gift_card_holds` and the append-only `gift_card_entries` ledger hold balances in US cents. Even the service role can only read them: every change goes through the database functions wrapped in `lib/giftCards/balance.ts`, which lock the card and take an idempotency key. `balance` includes `held`, so use `availableBalance`. Codes (`lib/giftCards/codes.ts`) are stored as an HMAC for lookup plus an encrypted copy, both keyed by `GIFT_CARD_SECRET`; never log a code or put one in a URL. Staff manage cards at `/admin/gift-cards`. The plan is in [docs/gifts-and-loyalty-plan.md](docs/gifts-and-loyalty-plan.md).

- **Sales switch**: `gift_card_settings.sales_enabled`, off by default and changed at `/admin/gift-cards`. While it is off, `/gift-cards` and its checkout work only for signed-in staff, and the menu link, homepage section, shop tile, footer link, sitemap and `llms.txt` entries are hidden (`giftCardsPromoted`). Preview deployments share the live database, so they are always staff only.
- **Purchases** (`lib/giftCards/purchases.ts`) are in `gift_card_purchases`, not `orders`, so they never reach Printify, profit or marketing. The Stripe session, payment intent and charge carry `giftCardPurchaseId`, and the Stripe webhook branches on it before any order code. `complete_gift_card_purchase` and `refund_gift_card_purchase` are safe to repeat and to run out of order. `test_mode` marks cards bought with a Stripe test key.
- **Emails** (`lib/giftCards/deliveries.ts`) are queued in `gift_card_emails`, one row per email, with the row id as the Resend idempotency key. They are transactional, so they ignore marketing unsubscribes. A scheduled card goes out at `deliver_at`; `deliver_timezone` is the buyer's time zone and is only used to show that time back.
- **Card design**: `GiftCardFace` draws the card everywhere on the site. Emails use a picture of it, `public/images/gift-card.jpg`, so replace that file when the design changes.
- **Print links** (`/gift-cards/print?t=`) are signed with `GIFT_CARD_SECRET`. That page shows the code, so it is left out of PostHog and GA4.
- **Spending switch**: `gift_card_settings.spending_enabled`, off by default and separate from sales. It is checked when a card is added and when checkout starts, never in the webhook, so an open checkout can still be paid after it is turned off.
- **Spending**: the cart keeps card ids (never codes) in the signed `me_gift_cards` cookie (`lib/giftCards/wallet.ts`). `priceGiftCardOrder` works out the total on the server: bundle or code, then products, then shipping. Stripe gets one coupon, `gift-card-<orderId>`, for the discount plus the gift card share. Without a gift card, checkout is unchanged. The part left to pay is $0 or at least $1.
- **Holds** (`lib/giftCards/orderPayments.ts`): held when checkout starts, captured by the Stripe webhook, released on expiry or failure, with a sweep in the `marketing-emails` schedule that checks the Stripe session first. A late payment takes the balance again; if it is gone, the order stops at `fulfillment_failed` with an alert.
- **Order amounts**: `orders.total` includes `gift_card_amount`, which is separate from `amount_discount`. `amount_refunded` covers both shares. Refunds go to the bank card first, then the gift card (`lib/orders/refundState.ts`). Revenue counts the full order, and a gift card sale is never revenue.
- **Discount codes with a gift card** are checked in `lib/stripe/checkoutCode.ts`. Stripe does not count those uses, so paid orders with `promotion_code_id` are counted and the code is deactivated when used up.
- **Disputes** (`lib/giftCards/disputes.ts`): a dispute on a gift card purchase freezes the card and emails the owner. Winning unfreezes it. Orders already paid with the card are listed, never cancelled.

### Refer a friend

A customer shares `/r/<code>`. The friend enters an email there and gets a single-use `FRIEND-` code for 15% off a first order. The customer gets $10 store credit once that order is delivered. The code is in `lib/referrals/`; staff see every referral at `/admin/referrals`.

- **Off switch**: `referral_settings.enabled`, off by default and changed at `/admin/referrals`. While it is off, only signed-in staff see the feature. Codes already sent still work and credit already earned is still released. Preview deployments are always staff only. Gift card spending must be on, or customers can't use their credit.
- **Settling**: `settle_referral(order)` is the only place that records a referred order, cancels it after a refund or releases the credit. It is safe to repeat and to run out of order. The Stripe and Printify webhooks, staff refunds and cancellations, and the `marketing-emails` schedule all call it through `lib/referrals/settle.ts`. Status and credit can't be written any other way, even by the service role.
- **Rules**: the order needs $30 or more of products after the discount. A refund cancels the reward unless $30 of products is still paid for. At most 10 rewards per referrer in 12 months. Past website and Shopify buyers can refer but can't be referred. An order to the referrer's address waits for staff. A refund after release freezes the unspent credit and emails the owner if some was spent.
- **The code** (`lib/stripe/referralCode.ts`, coupon `me-referral-15`) replaces the first-order popup offer. When it is applied from the saved-code cookie or with a gift card, checkout only accepts the email it was sent to. Stripe's own code box can't check that, but such an order earns no reward for the customer's own or existing accounts.
- **Test data**: `referrals.test_mode` comes from the Stripe key. Test referrals never earn live credit, and `is_test_gift_card` keeps their credit out of live orders.
- **Emails**: the offer and the reward skip unsubscribed addresses. The invite (7 days after delivery, once per customer, flow `referral_invite`) needs marketing consent (see Marketing). An unsubscribed referrer still gets the credit in their account.

### Creator programme

People who post about cars apply at `/creators`, staff approve them at `/admin/creators`, and their own code then gives anyone 15% off every order. They earn 10% commission, which the owner pays by hand in PayPal. The code is in `lib/creators/`; the plan is in [docs/creator-programme-plan.md](docs/creator-programme-plan.md).

- **Off switch**: `creator_settings.enabled`, off by default and changed at `/admin/creators`. While it is off, only signed-in staff see the page and can apply. Codes and links of approved creators keep working until the creator is paused. Preview deployments are always staff only.
- **Codes** (`lib/stripe/creatorCode.ts`, coupon `me-creator-15`): created in Stripe on approval, switched off by pausing. A creator code is 4 to 15 letters and numbers with no dash, checked by `lib/creators/codes.ts`. `?code=` links ignore them.
- **Link**: `/c/<code>` saves the code for 30 days in the same cookie as other saved codes, and the last link wins. The cart and checkout also have a field for it.
- **Attribution**: `orders.creator_id` is set at checkout from the saved or entered code, even when a better bundle price replaces the discount. The Stripe webhook overwrites it when another code was used on Stripe. With a creator code saved, Stripe's own code box is hidden so nothing can be added on top.
- **Commission**: `settle_creator_commission(order)` is the only place that records commission, follows refunds and sets the payable date (30 days after `delivered_at`). It is safe to repeat and to run out of order. It records Customer's Corner sales first and leaves out items whose design owner earns on them. `lib/orders/settleRewards.ts` calls it with the referral settling from the Stripe and Printify webhooks and staff actions, and `sweepCreators` catches the rest in the `marketing-emails` schedule. The rate is kept on each `creator_commissions` row. Orders with the creator's own email earn nothing. Refunds come off products first.
- **Payouts** (`lib/creators/payouts.ts`, `/admin/creators/payouts`): opening one fixes the amount and PayPal address, the owner sends the money by hand, then marks it as paid. One open payout per creator. The app never sends money. `amount` below `paid_out` on a commission means the difference comes off the next payout. The minimum is $25, or over $5 once paused. The owner gets the list on the first Monday, at `ADMIN_ALERT_EMAIL`.
- **Profit**: `orders.creator_commission` is a copy kept by a database trigger. Never write it.
- **Money tables** can only be read by the service role, apart from the email columns. Everything else changes through the database functions.
- **PayPal changes** wait in `new_paypal_*` until the creator confirms at `/creators/paypal?t=`. That page is left out of PostHog and GA4.
- **Dashboard** (`/account/creator`, `lib/creators/dashboard.ts`): `signedInCreator` in `lib/creators/session.ts` is the only way in. It matches the verified session email to an active or paused creator of the same Stripe mode, and refuses password sessions unless they are verified staff. Never look a creator up by an id, code or email from the browser. `creatorDashboard` returns only fields that are safe to show: no order ids or numbers, no cancel reasons, and a masked PayPal email. `/login` also sends links to active and paused creators who have no orders.
- **Clicks** (`lib/creators/clicks.ts`): `/c/<code>` counts a click with `after()`, so it never delays or breaks the redirect. `creator_clicks` holds one number per creator and day, and nothing about the visitor. Bots, link previews and prefetches are skipped. `creator_settings.clicks_since` is the day counting began.
- **Personal data**: `erase_creator` keeps payout records and the code. The sweep deletes rejected applications after 6 months. Creator emails never include customer details.
- **Test data**: `creators.test_mode` comes from the Stripe key, and staff can only decide applications and payouts from the same mode. An order only earns commission for a creator from its own mode.

### Gift page and reminders

`/gifts` lists products by occasion and budget (`lib/shop/giftIdeas.ts`). People save yearly dates there without an account and get an email 21 and 10 days before each one. The code is in `lib/giftReminders/`.

- **Off switch**: `gift_reminder_settings.enabled`, off by default and changed at `/admin/gift-reminders`. It covers the sign-up form and sending, not the page. While it is off, only signed-in staff see the form, nothing is sent, and links to change or stop reminders still work. Preview deployments are always staff only.
- **Confirming**: `gift_reminder_dates.confirmed_at` is per date, because anyone can type any address. It is set by a button on `/gifts/reminders?t=`, not by opening the link, so mail scanners can't confirm. Changing a date restarts it. Dates change only through the database functions.
- **Sending**: `processGiftReminders` runs in the `marketing-emails` schedule from 14:00 UTC. A reminder is due only if its day is after the day the date was confirmed, and at most 7 days late. `gift_reminder_emails` is unique per date, year and timing, and its id is the Resend idempotency key.
- **Links** are signed with `MARKETING_UNSUBSCRIBE_SECRET`. The reminders page is left out of PostHog and GA4. Never put a date's name in the confirmation email.
- **Consent** is separate from marketing: a marketing unsubscribe doesn't stop reminders, but a bounce, a complaint or a staff block does. Stopping deletes the address and its dates, and anonymising a customer does the same through a database trigger.

### Share my artwork

A button makes a link (`/s/<token>`) and a picture. It is under a finished design on the product page, on the order confirmation page, in the account, and on `/share?t=`, which the review email links to. Friends get "Make yours", never the original design. The code is in `lib/sharedDesigns/`, with the interface in `components/shop/share/`; staff see and remove links at `/admin/shared-designs`.

- **Off switch**: `shared_design_settings.enabled`, off by default and changed at `/admin/shared-designs`. While it is off, only signed-in staff see the button, and links already made keep working. Preview deployments are always staff only.
- **Orders and account** (`orderDesigns.ts`): one button per different design, for paid orders whose file still exists. Designer artwork counts once approved; brand tees, bundle copies and follow-up offers never do. The server trims the print file, so full-size artwork is never sent to the browser. One live link per item, kept by a unique index. `orderAccess.ts` finds the order from the Stripe session id, the signed email link or the verified session, never from an id or email sent by the browser.
- **Review email**: its link only opens `/share`. Sending or opening it creates nothing.
- **Friend offer** (`friendOffer.ts`): the shared page offers 15% off through the owner's own `/r/<code>` link, checked at view time. It needs referrals on and an owner (signed in, or a paid order) who can refer. The page never shows who shared it.
- **Full-size artwork never leaves the browser** on the product page: it is reduced to 800px wide first, and only the finished 1080x1350 JPEG is stored, under a random name in the private `shared-designs` bucket. Never put an artwork URL on the shared page. The paid download must stay the only full-size file.
- **Picture** (`picture.ts`): starts on black (#121212), or cream with a black M when the design would be hard to see. The customer can then pick black, cream, white, red or blue (`SHARE_BACKGROUNDS` in `path.ts`, and the `shared_designs_theme_check` constraint, so change them together). Picking a color replaces the picture behind the same link: `PUT /api/shared-designs/<token>` with the browser's key, or the order route with a `theme`. The address and M come from `public/images/share`. The light line around cut-outs is cleaned here only, not in print files or the paid download. It leaves out the other side and the small chest car. Corner text and logos are left out on the product page, but are part of the print file used for orders.
- **Before and after** (`photoFile.ts`, product page only): the customer can share or save their car photo next to the artwork. The photo is redrawn in the browser, which drops its metadata, and is never uploaded or shown on the shared page. With two cars it is the photo of the large one (`largeCarPhotoDataUrl`). The main button sends the pictures through the phone's share menu, and "Copy link" sends the link.
- **Page**: not indexed and left out of the sitemap, `llms.txt`, feeds, PostHog and GA4. Don't block it in `robots.txt`, or chat previews stop working. Use plain `<img>`, because the Next image cache would outlive a removal.
- **Removing**: the browser that made the link keeps a key in `localStorage` (`me_shared_links`) and only its hash is stored. That browser gets a remove button on the shared page, not in the share window, which shows no links or offers. A signed-in owner can remove links from `/account` on any device, and staff can remove any link. A link with a `customer_id` belongs to that customer only; `order_id` counts just for links without one. Removing deletes the picture and stops the page and preview.
- **Counts** are totals per link, with nothing about visitors. Bots, link previews, staff browsers and the sharer's own visits are skipped. Counts change only through `count_shared_design`.
- **Orders**: `lib/analytics/sharedSource.ts` remembers the shared page for the visit under the same consent rules as car pages. Checkout saves it on `orders.shared_design_id` after responding, so it never affects price or stops checkout.
- **Personal data**: `customer_id` (signed in, or the buyer) and `order_id` say whose link it is, for the account list, the friend offer, and so that anonymising a customer deletes their links. `sweepSharedDesigns` in the `marketing-emails` schedule deletes leftover pictures, and links nobody shared or opened within 7 days.

### Customer's Corner

A customer's finished design can be listed so other people can buy it on a t-shirt, hoodie, poster or canvas. The code is in `lib/customersCorner/`, with the pages in `components/shop/corner/` and staff pages at `/admin/customers-corner/listings`. The decisions and the four PRs are in [docs/customers-corner-plan.md](docs/customers-corner-plan.md). Buying works for whoever can see the shop.

- **Off switch**: `customers_corner_settings.enabled`, off by default and changed at `/admin/customers-corner/listings`. While it is off, customers see the older gallery (`CornerGallery`, from `customers_corner_builds`) and only signed-in staff see the shop. The menu link, sitemap, JSON-LD and `llms.txt` follow it. Preview deployments are always staff only. The launch checklist is in the plan document.
- **Reading**: RLS lets the public read live listings only while the switch is on, and only safe columns. Never grant order ids, customer ids or `artwork`. Pages read with the anon key when the shop is open and the service role only for staff.
- **Listing** (`listings.ts`): one per order item. `isListable` decides which items: paid orders, not brand tees, bundle copies or follow-up offers, and designer artwork only once approved. A database trigger refuses a live listing without a paid order or with an anonymised customer.
- **Taking down**: cancelling or fully refunding the order takes the listing down in a database trigger, whichever code did it. A part refund doesn't. Anonymising a customer deletes their listings. A live listing always has `artwork` and a taken down one never does, so restoring makes the previews again from the print file.
- **Pictures**: print files never leave the server. `artwork.ts` keeps a trimmed copy of at most 1200px in the private `customers-corner` bucket, and `/customers-corner/images/<slug>/<file>` draws it on the blank product as a JPEG. Never send the copy itself. Use plain `<img>`, because the Next image cache would outlive a take-down. Pictures are cached for 5 minutes.
- **Placement** (`placement.ts`): the only place that decides where artwork goes on each product. The print files for listed designs must use it too, so buyers get what the preview showed. A design keeps its sides on t-shirts and hoodies; posters and canvas get the main side.
- **Price** (`price.ts`): the variant price minus $3, plus the $8 second side fee on two-sided apparel.
- **Buying** (`buying.ts`): the cart sends only the design's slug, product, color, size and quantity. `priceCheckoutItems` looks the design up, checks that it is live and sets the price. All codes and gift cards work, but there are no set offers, downloads or share links for a bought design, and the buyer can't list it. A cart with a listed design gets no abandoned checkout email, because its link would reopen the checkout after a take-down.
- **On the order item**: `customization.listing` keeps the listing id, the name and the original print files, so a paid order can still be printed after a take-down or after the owner is anonymised. Never send `listing.source` to the browser. `orderItemName` in `lib/orders/itemName.ts` gives the name to show.
- **Print files** (`prints.ts`): made in `fulfillOrder` just before Printify, from the original file, never from the 1200px copy. Until then the item has no print file, so it can't be submitted by mistake. `order_items_ai_artwork_check` allows that for listed designs only. A failure stops the order at `fulfillment_failed`, and a retry is safe. The same step saves a picture for the order, because the preview stops after a take-down.
- **Listing fees** (`fees.ts` has the prices): $5 apparel, $2.50 poster, $2.50 canvas, at most $8 per design. `applyListingFees` in `lib/checkout/pricing.ts` sets the fee on the server, once per design, and never on bundle copies, brand tees or bought designs. `useListingOffer` asks `/api/customers-corner/listing` whether the visitor can list, because product pages are static. While the shop is off, only staff see the fee, the popup and the account section, and customers keep the older opt-in. `LISTING_ON_PRODUCT_PAGES` in `fees.ts` is `false` for now, at the owner's request, so product pages don't offer a listing to anyone, staff included, whatever the shop switch says. The account section doesn't depend on it.
- **Fee with an order**: it is in the item's `addons_total` and `customization.listingFee`, so it counts in totals, refunds, revenue, profit, creator commission and the referral minimum. It never reaches Printify and doesn't change shipping or bundle prices. Show it on its own line with `splitListingFee`.
- **Fee from the account** (`ownerDesigns.ts`): has its own Stripe checkout, marked with `listingFeeId`, and the webhook branches on it before any order code. The owner is found only from the verified session. These fees are not in revenue or profit; `/admin/customers-corner/listings` shows the totals.
- **Going live** (`listingFees.ts`): `customers_corner_fees` has one row per payment. `settleOrderFees` runs after the response in the Stripe webhook and staff actions, and `sweepListingFees` in the `marketing-emails` schedule catches the rest. It is safe to repeat, and a failure never stops an order. Designer orders wait for approved artwork.
- **Held for staff**: unsafe text (`unsafeText.ts`), a test payment while the shop is on, artwork the customer already listed, or repeated failures. Staff decide at `/admin/customers-corner/listings/review/<id>`. A fee whose design never went live emails the shop owner to refund it by hand, unless the order's refund already covers it.
- **Owners** can take a design down in the account, which doesn't cancel paid orders. Only staff can restore it.
- **Public details**: first name and an optional Instagram handle. Never the car photo or the surname.
- **Owner's link** (`ownerLink.ts`): `/d/<code>` opens the design and saves the code for 30 days in the `me_corner_link` cookie, under the same rules as other saved codes. It takes 10% off that owner's designs only. `withSavedOwnerLink` lowers the item prices on the server at checkout and in the gift card quote, and Stripe's own code box is hidden on those orders. With a saved code or gift card discount, the bigger saving wins and the other isn't used.
- **Commission** (`commission.ts`): `settle_corner_commission(order)` is the only place that records sales, follows refunds and disputes, and sets the payable date (30 days after `delivered_at`). One row per sold item in `customers_corner_commissions`, 10% of what was paid for it after discounts, without shipping or listing fees. It is safe to repeat and to run out of order. `settleOrderRewards` calls it before the creator settling, and `sweepOwnerCommission` in the `marketing-emails` schedule catches the rest. The rate and days are in the database too (`private.corner_rate`, `private.corner_payable_days`), so change them together.
- **Who earns**: the listing's customer, also for designs listed by staff. Their own orders earn nothing. An order to an address they used waits in `review` until staff decide at `/admin/customers-corner/payouts`. Taking a design down doesn't change sales already paid.
- **Disputes** (`lib/orders/disputes.ts`): an open dispute puts the commission on hold, a lost one sets it to 0.
- **Payout choice** (`ownerPaypal.ts`): PayPal or store credit, picked in the account. A PayPal address counts only after the owner confirms it at `/customers-corner/paypal?t=`, which is left out of PostHog and GA4. Until they choose, the money waits. An owner who is also a creator has two separate payouts.
- **Payouts** (`ownerPayouts.ts`): PayPal works like creator payouts, with the same $25 minimum and a separate monthly list. The app never sends money. Store credit is added automatically to one code per owner through `settle_corner_credit`. After a refund, unspent credit is taken back and the rest comes off later earnings.
- **Earnings in the account** (`earnings.ts`): `provenEmail` is the only way in, so a password session sees no earnings, links or payout choice. Never return order ids, order numbers, buyers or a full PayPal address.
- **Emails** (`ownerEmails.ts`): a sale, money ready (at most weekly), a payout and PayPal changes. They never include buyer details. A marketing unsubscribe doesn't stop them, but a bounce, a complaint or a staff block does.
- **Profit**: `orders.corner_commission` is a copy kept by a database trigger. Never write it.
- **Google Shopping**: the feed adds live, ticked designs only while the shop is on. Pictures are the public previews.
- **Anonymising**: refused while a payout is open. It cancels unpaid commission, clears the PayPal address and keeps payout records. It also closes an open listing payment page. A fee that can't be used any more gets `refund_due`, which emails the shop owner to refund it.
- **Test data**: test orders make test owners, commission and credit, kept apart from live ones by `test_mode`.

### Car pages

`/cars` lists car models and `/cars/<slug>` has one page per model, managed at `/admin/cars`. The code is in `lib/cars/`, with the page in `components/cars/`.

- **Publishing**: a car is public when `car_pages.published_at` is set. `publishProblems` in `lib/cars/model.ts` and the `car_pages_ready_to_publish` constraint both require the before and after images, their descriptions, every text field and at least one generation, so change them together. RLS lets the public read published rows only, and only the service role can write.
- **Drafts**: this repository is public, so never commit the copy of an unpublished car. Staff see a draft at `/cars/preview/<id>`.
- **Images** are in the private `car-pages` bucket. `/cars/<slug>/images/<file>` serves a file only while a published car uses it, and `/api/admin/cars/images/<file>` serves staff. An image can also be a file in `public/images/cars`, `catalog` or `gallery/builds`. Never show a picture of another model: a product with no photo gets the car's cut-out on a blank, or its artwork.
- **Car library**: `CarLibraryPicker` is used in the car editor and in Admin Studio. The editor copies the chosen photo into `car-pages`, so library files stay private. Watermarked photos need a second confirmation.
- **Empty state**: with no published cars, `/cars` is not indexed and is left out of the sitemap and `llms.txt`.
- **Links**: `promotedCars` in `lib/cars/promoted.ts` is the only place that decides whether the site links to `/cars` (menu, footer, homepage row, product pages, `/gifts`, Customer's Corner). It returns nothing below 5 published cars or when the lookup fails. The list is cached under `CARS_TAG` for an hour so static pages stay static, and saving, publishing or unpublishing in admin clears it. A change made straight in the database can take an hour to show.
- **Tracking**: only the car's slug is ever kept or sent. `lib/analytics/carSource.ts` remembers the last car page of the visit in memory, and in `sessionStorage` only after cookies are accepted. Nothing is kept after Reject or in a staff browser. Checkout sends it, `carForCheckout` drops anything that isn't a published car, and the Stripe webhook adds it to `order_paid`. It never affects price, creator or referral attribution, and a failure never stops checkout. Results are at `/admin/cars`, from PostHog, without Stripe test orders.

### Car library

`/admin/car-library` manages private source car photos for mockups and illustrations. Files live in the private `car-library` bucket (`photos/<id>`, `thumbs/<id>.webp`) and labels in `car_library_photos`, both service-role only. `lib/carLibrary/storage.ts` strips photo metadata and builds thumbnails on upload. To find a photo for a task, query `car_library_photos` and sign its `storage_path`. The shop owner has confirmed that every customer in the library, including future uploads, consented to use of their photo, number plates included. `has_watermark` marks photos with a visible photographer credit or logo.

### SEO and agent readiness

`lib/seo/` holds page metadata (`pageMetadata`), JSON-LD builders, the review summary for product stars, `llms.txt` / `llms-full.txt` text and the Merchant Center feed (`/feeds/google-shopping.xml`). Product stars count only ratings linked to that product: every Etsy rating on the listings in `products.etsy_listing_ids` (set in the admin product form; all-time totals in `etsy_listing_ratings`, refreshed by "Import from Etsy"), plus review-request reviews whose order has the product in `order_items`. Only published reviews with text appear as `review` entries. Middleware answers `Accept: text/markdown` with Markdown for `/` (`/index.md`) and a Markdown 404 for unknown paths; add new top-level routes to `lib/seo/markdownNegotiation.ts`.

### Images / Next image config

[next.config.mjs](next.config.mjs) only whitelists three remote-image hosts: Supabase public storage, `images.printify.com`, and `images-api.printify.com`. New external image sources must be added there or `<Image>` will reject them.

## Live mode

- **Production** uses Stripe live keys and `PRINTIFY_DRY_RUN=false`. Paid orders create **on-hold** Printify orders that are approved by hand. **Preview and Development** use Stripe test keys and dry run. Never run a checkout against production.
- **Stripe webhook**: `/api/webhooks/stripe`, verified with `STRIPE_WEBHOOK_SECRET`. It handles `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`, `charge.dispute.created` and `charge.dispute.closed`. Each Stripe account should have one endpoint per environment. A test endpoint pointed at production makes test checkouts create real Printify orders.
- **Printify webhook**: `/api/webhooks/printify`, verified with `PRINTIFY_WEBHOOK_SECRET`.
- **Site URL**: canonical, sitemap, robots, Open Graph and email links use `siteUrl()` in [lib/email/layout.ts](lib/email/layout.ts). It reads `SITE_URL`, then `NEXT_PUBLIC_SITE_URL`, then `VERCEL_PROJECT_PRODUCTION_URL`. Never hardcode a host such as `motorelement.vercel.app`.
- **Domain**: motorelement.com is served by Vercel. The old Shopify URLs (`/pages/*`, `/policies/*`, `/collections/*`, `/products/*`, `/blogs/*`, `/account/*`) are 301 redirects in [next.config.mjs](next.config.mjs), so keep them when editing routes. A new page under `/account/` must be excluded there, as `/account/creator` is.
- **Go-live runbook** and the remaining steps are in [docs/pending-plan.md](docs/pending-plan.md).

## Conventions

- **No code comments by default** — enforced by [.cursor/rules/no-comments.mdc](.cursor/rules/no-comments.mdc). Don't add `//`, `/* */`, or `/** */` blocks unless the user explicitly asks. Use clear naming instead.
- The codebase mixes single and double quotes / with-and-without semicolons across files — match the surrounding file's style rather than imposing a project-wide preference.
- Server-only modules (anything using `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `PRINTIFY_API_KEY`, `FAL_API_KEY`) must never be imported from a `'use client'` component or its transitive deps.
