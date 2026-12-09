# Motor Element — Production Plan

## Decisions
| Topic | Decision |
|---|---|
| Checkout | Stripe Checkout → Stripe webhook → Printify (auto-submit). Designer items are paid upfront and held until the admin approves the artwork. |
| Stripe mode | **Test keys for now.** Everything is built and verified in test mode. Live keys are switched in the go-live PR only. |
| Currency | USD only (current), same 20 shipping countries. |
| Internal Etsy work | Admin-only Studio at `/admin/studio`. No Stripe; manual address → Printify. |
| Admin scope v1 | Products & variants CRUD, Orders management, Customers CRM, Content CMS. |
| Accounts | Guest checkout + transactional emails. Optional magic-link login to view orders. |
| Email marketing | Resend (flows built in-app). |
| Image enhancement | Invisible AI upscale for print after the customer confirms or pays. |
| Domain | Replaces the Shopify store on motorelement.com as a fresh start (no data migration; keep the Shopify export as an archive, 301 the important old URLs). |
| Parked (not v1) | AI chat, Affiliation, Creator storefronts ("Add your own store"), Owners rides community. |

---

## Feature checklist status (verified in code, 2026-12-02)

| Feature | Status | Notes |
|---|---|---|
| Send to designer | ✅ Done, needs moving | `/api/designer-order` emails a brief. The browser fires it at checkout **before payment**. PR 5 moves it to the Stripe webhook. |
| Preset Motor Element logos in corner | ✅ Done | 5 presets in `LOGO_CORNER_PRESETS` (light/dark pairs). |
| AI or designer option | ✅ Done | `illustrationMode: 'ai' \| 'designer'`. A third public option, "Upload existing illustration — TEST", is still visible on the live page. |
| Download HQ image after checkout | ⚠️ Partial | $9.99 add-on exists, but the file is handed out without payment and isn't upscaled. Fixed in PR 5 + PR 8. |
| Generated images into gallery | ❌ Not done | `GallerySection` uses hardcoded static images. Covered by Customer's Corner (PR 15). |
| Contact us | ❌ Not done | `/contact` returns 404. So do `/faq`, `/shipping`, `/returns`, `/terms`, `/privacy`, all linked from the footer. Social links point to generic domains. |
| Mobile hero image | ❌ Not done | Hero uses one desktop image (`/images/hero-img2.jpg`). |
| Homepage mobile UX | ❌ Not audited in detail | Included in PR 11. |
| Image enhancement on confirm | ❌ | PR 8. |
| Upsell bundle (poster etc.) after add to cart | ✅ | PR 20: hoodie/mug/tee with the same design at 15% off, in the cart drawer and cart page. Poster/canvas still have no Printify product. |
| Upsell Motor Element tee | ✅ | PR 20: $25 Classic Tee add-on (Black/White) with a placeholder wordmark print file. |
| Customer's Corner | ❌ | PR 15. |
| Text placement / background recommendations | ❌ | PR 21. |
| Limited-offer products with preset backgrounds | ❌ | PR 22. |
| Customer-bought popups | ❌ | PR 23. |
| Email marketing (generated, lost cart, lost checkout) | ❌ | PR 24. |
| 10% first-order popup | ❌ | PR 23. |
| Affiliation, Own store, Owners rides, AI chat | ⏸ Parked | |

---

## Product page audit — `/product/classic-tee`

Checked live on desktop (1440px) and mobile (375px).

### Performance & structure
1. **Every visit starts with a blank skeleton.** Colors, sizes and images are fetched in the browser from `/api/printify/product/:id` with `cache: "no-store"`, so every view hits Printify. Fix: render on the server from DB variants (PR 10/14 move them into the DB) with caching, so the page arrives complete. This helps load speed, SEO and conversion.
2. No product structured data (JSON-LD) and a generic meta description.

### Above the fold
3. **The hero image is a blank white tee.** It sells a blank shirt, not the product (your car on a tee). Lead with finished examples: a before → after (car photo → tee) slider, the two lifestyle shots, and a short "Your car. Illustrated. Printed." promise.
4. **The description is Printify supplier copy** ("The Gildan Softstyle® 64000 redefines…"). Replace it with 2–3 benefit bullets. Move fabric, fit and care details into an accordion with a **size guide**.
5. **Price shows $35 with no context.** Add "Free illustration included · Ships in X–Y days · From $35". Show the add-on prices (designer, rush, HQ download) where they're chosen, not only at checkout.

### Customizer
6. **There's no sense of steps.** Add a stepper: ① Upload your car → ② Get your illustration → ③ Style it (background, text, corner logo) → ④ Pick color & size → Add to cart. Collapse finished steps.
7. **The three creation buttons are confusing.** Captions ("INSTANT", "2–3 DAYS", "TEST") sit under the buttons like stray labels, and the disabled red/grey buttons look broken before a photo is uploaded. Replace them with two selectable cards:
   - **AI illustration**: instant, included, with an example image.
   - **Designer illustration**: 2–3 days, +$X, with an example image.

   Remove "Upload existing illustration (TEST)" from the public page; it moves to Admin Studio.
8. **"Or paste image URL" is a developer feature.** Remove it, or tuck it under "More options". Add **photo tips** next to the upload ("side/¾ angle, full car in frame, daylight") with good and bad thumbnails.
9. "Customisation notes" sits beside the upload on desktop and has no guidance. Give it example placeholders ("lower the car, remove the plate, add rims in bronze").
10. **The primary CTA, "Finalise and add to cart", is muted green while disabled.** It's off-brand (red is the brand action color), and "Finalise" is unclear. Use "Add to cart — $35" in brand red. While disabled, say what's missing ("Upload a photo to continue").
11. "Select a product to see mockup" placeholder text sits in the empty mockup area. Show the blank garment in the selected color with a dashed print zone instead.
12. **Add the Customer's Corner opt-in** checkbox near Add to cart: "Feature my build in Customer's Corner".

### Mobile specifics
13. The customer scrolls past the hero, price and a long supplier description before reaching the customizer. Put the customizer right after title and price, and move the description into an accordion below.
14. **Add a sticky bottom bar** on mobile with price, current step and the primary CTA.
15. Make the generated result and live mockup the visual focus on mobile. Today the image gallery at the top doesn't update with the design.

### Trust & conversion
16. Nothing reassures near the CTA. Add: star rating plus review count, "Free reprint if anything's wrong" (already promised in the FAQ), shipping time and cost, secure-payment icons.
17. Below the fold, add reviews with customer photos, an FAQ accordion (sizing, shipping, how the illustration works), and "More of your build on…" cross-sells.
18. Fix the 404 footer links and set the real social URLs.

---

## PR roadmap

Phases 0–1 block taking money. The order follows dependencies.

### Phase 0 — Foundations & lockdown

**PR 1 — Schema in repo + types**
- `supabase db pull` → `supabase/migrations/0000_baseline.sql`. Generate `types/supabase.ts`.
- Enable and review RLS on every table.
- Add `products.visibility` (`public | hidden | internal`), `orders.channel` (`web | etsy | manual`), `orders.stripe_session_id UNIQUE`, and order statuses: `pending, paid, awaiting_artwork, in_production, shipped, delivered, cancelled, refunded, fulfillment_failed`.

**PR 2 — Admin auth**
- Admin role in `app_metadata.role`. `requireAdmin()` used by middleware, the admin layout and every admin route/action.
- Admin layout with nav.
- Gate or delete `/api/test/printify-order`, `POST /api/products`, `POST /api/orders`. Delete the `/api/illustrations` stub.

**PR 3 — Public API abuse protection**
- Durable rate limiter (Upstash via Vercel Marketplace, or a Supabase table) on `generate`, `approve-transparent`, `save-*`, `designer-order`.
- Per-session generation quota on `/api/generate`. Admin exempt.
- Allowlist hosts in `fetch-image` / `proxy-image`. Upload size/type limits.

### Phase 1 — Paid checkout (Stripe test mode)

**PR 4 — Server-side pricing + pending order**
- `/api/checkout` gets product/variant/qty/addons/artwork refs only. Prices are computed server-side from DB plus addon fee helpers.
- Insert `orders` (`pending`) + `order_items` with per-item artwork before creating the session. Stripe metadata holds only `orderId`. This fixes the "one artwork for every cart line" bug.
- Checkout page redirects to Stripe. Remove the `/api/test/printify-order` call.
- `allow_promotion_codes: true` (needed for the 10% popup and the Shopify-era codes you recreate).
- Local testing: `stripe listen --forward-to localhost:3000/api/webhooks/stripe`. Add a test-mode webhook endpoint for Vercel previews.

**PR 5 — Stripe webhook → fulfillment**
- Idempotent on `event.id`. Upsert `customers` by email. Order → `paid`. `order_events` timeline.
- AI items → shared `lib/printify/submitOrder.ts` → Printify. Designer items → `awaiting_artwork` + designer brief email (moved off the client).
- `fulfillment_failed` + admin alert on Printify error.
- Handle `checkout.session.expired` (feeds abandoned-checkout emails) and `charge.refunded`.
- `/order-confirmation` reads from DB. Paid HQ downloads are offered only there and by email.

**PR 6 — Printify webhook hardening**
- Signature verification + a webhook registration script.
- Correct the status map. Store carrier, tracking number and tracking URL.

**PR 7 — Transactional email (Resend)**
- Order confirmation, designer order received, shipped (tracking), delivered, refund. Admin alerts.
- Verify the Resend sending domain for motorelement.com.

**PR 8 — Print-quality pipeline (AI upscale)**
- On payment (webhook), upscale the confirmed artwork via a fal upscaler before submitting to Printify. Store `print_file_url` per order item.
- The paid HQ download delivers the upscaled file. Admin Studio exports use the same pipeline.

### Phase 2 — Internal Studio

**PR 9 — `/admin/studio`**
- Customizer for any product, including `internal` ones. No quotas. Includes "Upload existing illustration".
- Export print files (upscaled).
- Manual order: Etsy order #, address, variant → `submitOrder` → order with `channel = 'etsy'`. Optional "Printify draft only" toggle.
- Storefront hides non-`public` products everywhere.

### Phase 3 — Storefront UX

**PR 10 — Product page rebuild** (audit items 1–17)
- Server-rendered product data, stepper, option cards with prices, sticky mobile CTA, trust block, accordion details + size guide, photo tips, brand-red CTA with missing-step messaging, Customer's Corner opt-in, JSON-LD.
- Remove the TEST option and the paste-URL field from the public page. Remove `TestArtworkDownload`.

**PR 11 — Homepage mobile + mobile hero**
- Art-directed hero via `<picture>` / separate mobile asset. Mobile spacing/type pass on every homepage section. Real before/after content.

**PR 12 — Static pages**
- Contact (form → Resend + admin inbox in the CRM later), FAQ, Shipping, Returns, Terms, Privacy, cookie consent.
- Fix footer and social links. `not-found.tsx` / `error.tsx`.
- 301 redirects for key Shopify URLs (`/pages/customers-corner` → `/customers-corner`, `/collections/*`, `/products/*` → closest match).

### Phase 4 — CMS / CRM

**PR 13 — Admin UI kit**: tables (pagination/search/filter), forms, toasts, confirm dialog, server-action pattern.

**PR 14 — Products & variants CRUD**: `product_variants`, `product_images`, `print_areas` tables. Editor. "Sync from Printify". Replaces hardcoded `variants.ts` / `printAreas.ts` (seeded from current values). Adds poster/canvas products for upsells.

**PR 15 — Generations library + Customer's Corner**
- Admin gallery of `generated_car_images` / `generated_backgrounds`, linked to orders. Drop the dead `illustrations` table.
- Customer's Corner: checkout opt-in flag → admin approve/feature → public `/customers-corner` page (car + finished mockup + first name/city). Approved builds also feed the homepage gallery, replacing the static images. Include a clear explanation section ("Tick the box when you order and your build could be featured here").

**PR 16 — Orders management**: list and filters, detail page (artwork, print files, timeline, Stripe/Printify links, notes), retry/cancel/refund, designer artwork upload → approve → submit.

**PR 17 — Customers CRM**: list (LTV, orders, channel), profile, tags/notes, marketing consent, CSV export, contact-form messages.

**PR 18 — Content CMS**: DB-backed hero, how-it-works, FAQ, reviews, about, announcement bar, cached with `revalidateTag`.

**PR 19 — Discounts & dashboard**: admin over Stripe coupons/promotion codes. Metrics: revenue, AOV, status breakdown, failed fulfillments, generation spend, web vs Etsy.

### Phase 5 — Growth features

**PR 20 — Upsells**
- After add to cart: a modal/drawer offering **the same design on a poster/mug/hoodie** with a bundle discount. It renders a live mockup with the customer's artwork, so it's one click to add.
- Motor Element branded tee as a cart/checkout add-on.
- Bundle pricing enforced server-side (PR 4 pricing).

**PR 21 — Smart recommendations**
- Recommend backgrounds and text placement from tags on the generated car (vision tagging at generation: car origin JDM/Euro/US, body color, era) → ranked presets ("Wangan / Touge / Shibuya suit this build"). Text placement defaults by garment side and color.

**PR 22 — Limited drops**
- Products with a locked preset background, `available_from/until`, optional stock cap, countdown badge, and a "Limited" collection on the homepage. Managed in the Products admin.

**PR 23 — On-site conversion**
- First-order 10% popup: email capture → Resend audience → unique single-use Stripe promotion code emailed. Shown once, delayed or on exit-intent, suppressed for customers.
- "Recently ordered" social-proof toasts from real recent orders (first name + city + product, anonymised, opt-out in admin).

**PR 24 — Email marketing flows (Resend + Vercel Schedules)**
- Abandoned checkout: `checkout.session.expired` with email → recovery email with the design mockup + Stripe recovery link (1h, 24h).
- Abandoned cart / generated-not-purchased: requires capturing email in the customizer (e.g. "Email me my illustration" before or after generation). Sends the mockup with a link back to the saved design.
- Unsubscribe + consent tracking (GDPR, since you ship to EU/MT).

### Phase 6 — Launch readiness

**PR 25 — Customer order access**: guest lookup (email + order #) + magic link. Fix the `/api/orders?customerId=` leak.

**PR 26 — Observability**: Sentry, Vercel Analytics, env validation, Playwright smoke test (generate (mocked) → cart → Stripe test checkout → webhook → admin).

**PR 27 — Go-live**
- Stripe **live** keys + live webhook. Printify webhooks. Resend DNS.
- Point motorelement.com at Vercel (after exporting the Shopify archive).
- Supabase backups, admin role set, knip/lint cleanup, `CLAUDE.md` update.

---

## Suggested order
1. PR 1 → 2 → 3 → 4 → 5, then 6 / 7 / 8 in parallel
2. PR 9 (Studio) once `submitOrder` exists (after PR 5)
3. PR 10 / 11 / 12 can run in parallel with Phase 1 (storefront files only)
4. PR 13 → 14–19
5. PR 20–24 (20 needs 14; 23–24 need 7)
6. PR 25–27

## Open questions
- Email capture point for "generated but not purchased" follow-ups: before generation (a gate), or optional after the first result?
- Upsell products: which poster/canvas Printify blueprints and providers, and the bundle discount %?
- Customer's Corner: show the customer's first name/city, or anonymous?
- Designer add-on price and rush fee (currently in `lib/shop/designerAddons.ts`). Keep as is?
