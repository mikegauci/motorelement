# Gifts and Loyalty Plan

Agreed 2026-12-25. Three features: digital gift cards, refer a friend, and a gift page with occasion reminders. Gift cards come first because referral credit uses the same balance system.

## Decisions

| Area | Decision |
|---|---|
| Gift card value | Dollar balance. Leftover value stays on the card |
| Amounts | $25, $50, $75, $100, or custom from $10 to $250 (USD) |
| Gift card expiry | Never |
| What it covers | Products and shipping, including $0 orders |
| Combining | One discount code plus gift card. The discount comes off first |
| Delivery | Email now or on a chosen date, with a message, plus a printable version |
| Referral reward | Friend gets 15% off their first order. Referrer gets $10 store credit |
| Referral credit | Released when the friend's order is delivered. Expires after 12 months |
| Referral limits | 10 rewards per referrer per year. Friend's order must be $30 or more before shipping |
| Who can refer | Paying customers only |
| Friend offer and popup | The 15% replaces the 10% first-order offer. They do not stack |
| Reminders | Several dates per email address, repeating yearly, no account needed |
| Reminder timing | 21 and 10 days before the date |

## PR 1: Balance system

- [x] Tables for gift cards / store credit and an append-only ledger of every balance change, service-role only with RLS enabled.
- [x] Atomic, idempotent database functions to issue, hold, capture, release, refund, adjust and disable. A balance can never go below zero, and concurrent checkouts cannot spend the same money twice.
- [x] Codes are stored hashed for lookup, with the last four characters kept for display. An encrypted copy lets PR 2 send scheduled cards and resend the same code. Both use `GIFT_CARD_SECRET`.
- [x] Server helpers for code generation, normalisation, balance lookup and the operations above. Lookups are rate limited.
- [x] Admin page to find, issue, adjust and disable cards, with the ledger history and the staff member behind each change.
- [x] Nothing visible to customers.

Settled while building: issuing, adjusting, disabling and showing a code need a recent authenticator code. Disabling freezes the balance and can be undone. Refunding expired credit makes it usable for 30 more days.

Before PR 2 is merged: set `GIFT_CARD_SECRET` in Vercel, using the same value everywhere that shares the database. It is required, so a production build fails without it.

Done when: the SQL is approved and applied, concurrency and idempotency are tested, and staff can manage a card from admin.

## PR 2: Buy and send

- [x] `/gift-cards` page with amount, recipient, sender, message, send date and preview.
- [x] Separate Stripe checkout: no shipping, no discount codes, not payable by gift card.
- [x] The Stripe webhook issues the card once per payment and never sends it to Printify.
- [x] The existing marketing cron route sends scheduled cards. Delivery is transactional, so marketing unsubscribes do not block it.
- [x] Printable version, resend from admin and a balance check page.
- [x] Refunding a purchase cancels the unspent balance and alerts the admin if some is already spent.

Settled while building: purchases have their own table and `GC-` reference. Buyers can schedule a card for a date and time in their own time zone, up to 365 days ahead. A part refund takes the same amount off the card. The buyer and the recipient both get the print link. Checkout is charged in USD only. Buying has its own off switch at `/admin/gift-cards`, off by default, and staff can buy while it is off.

## PR 3: Spend

- [x] Gift card and discount code fields in the cart. Stripe's own code box cannot be used in a session that already has a discount applied.
- [x] Order of calculation: bundle or discount code, then gift card on products, then gift card on shipping.
- [x] Hold the balance when checkout starts. Capture on payment, release on expiry, failure or cancellation.
- [x] $0 orders, which have no payment intent, still reach fulfilment, emails and order costs.
- [x] Refunds return the gift card share to the card.
- [x] Profit reports treat a gift card sale as money owed, and count revenue when it is spent.
- [x] An off switch for spending gift cards. Buying already has one.
- [x] Refuse cards whose purchase has `test_mode` set, unless Stripe is in test mode too.
- [x] A dispute on a gift card purchase freezes the card and alerts the admin.

Settled while building: up to 5 cards or credits per order, and credit that expires soonest is spent first. Refunds go to the bank card first, then the gift card. Free store credit counts as revenue when spent, like a bought card. Our discount code field appears only after a gift card is added. A first-order code asks for the email in the cart. A bundle and a code don't stack when a gift card is used; the better one wins. The part left to pay is $0 or at least $1. Gift card checkouts last 31 minutes and send no recovery email. A dispute never cancels an order that the card already paid for.

Before launch: add `charge.dispute.created` and `charge.dispute.closed` to the live Stripe webhook, then turn on spending before sales.

Turn on sales at `/admin/gift-cards` only after this PR is live, so nobody can buy a card they cannot use.

## PR 4: Refer a friend

- [x] Referral link on the order confirmation page, in the account and in a post-delivery email.
- [x] 15% first-order offer for the friend, replacing the popup offer.
- [x] $10 credit released on delivery and cancelled if the order was refunded.
- [x] Block self-referrals and existing customers. Apply the yearly limit and minimum order.
- [x] Admin view of referrals and rewards.
- [x] An off switch at `/admin/referrals`, off by default.

Settled while building: the friend enters an email on the referral page and gets a single-use code, valid for 30 days, that works with and without a gift card. The credit code is emailed on release and also shown in the account with a button that adds it to the cart. The $30 minimum is products after the 15%, before shipping, and money paid by gift card counts. Smaller orders still get the 15% but earn no credit. A part refund keeps the reward if $30 of products is still paid for. A refund after release freezes the unspent credit and alerts the owner about the rest. Old Shopify buyers count as customers: they can refer, but can't use the 15%. An order to the referrer's address waits for staff. The referral email goes out 7 days after delivery, once per customer, and only to buyers who agreed to marketing emails, at checkout or in the 10% popup, and have not unsubscribed. The credit email still goes to every referrer who has not unsubscribed.

Known limits: if a carrier never reports delivery, the credit isn't released. Staff can issue store credit by hand at `/admin/gift-cards`. If a bundle saves more than 15%, the bundle price is used, not the code, and the referrer earns nothing.

Before launch: turn on gift card spending, then turn on refer a friend at `/admin/referrals`.

## PR 5: Gift page and reminders

- [x] `/gifts` page by occasion and budget, with gift cards and the reminder form.
- [x] Email confirmation before any reminder is sent. Reminder consent is separate from marketing consent.
- [x] Yearly reminders at 21 and 10 days, with a signed link to edit or stop them.
- [x] Add the new routes to the sitemap, `llms.txt` and `lib/seo/markdownNegotiation.ts`.
- [x] An off switch for reminders at `/admin/gift-reminders`, off by default.

Settled while building: occasions are Father's Day, Mother's Day (May), Christmas, Valentine's Day, St. Patrick's Day, 4th of July, Black Friday, birthday, anniversary and new or first car. Budgets are under $30, $30 to $40 and over $40, from live prices. Holidays are one tap and their date is worked out each year. Other dates can have a name of up to 40 characters. The `/gifts` page is live as soon as it is deployed; the switch covers only the sign-up form and the reminder emails. The 21 day email has gift ideas and an order-by date, the 10 day email says to order now or send a gift card, and neither has a discount. A date added late skips the reminders that have already passed. A missed reminder is sent up to 7 days late, then skipped. February 29 counts as February 28 in other years. Unconfirmed dates are deleted after 7 days.

Before launch: apply `20261225234500_gift_reminders.sql`, add reminders to the privacy policy, then turn them on at `/admin/gift-reminders`.

Target: early May 2027, ahead of Father's Day on June 20, 2027.

## Risks

- PR 3 changes the live checkout. Test it fully in Stripe test mode and launch it with the off switch available. Never run a checkout against production.
- Schema changes go to the live Supabase project only after the SQL is shown and approved.
- Ask an accountant how to treat gift card sales, unspent balances and sales tax before PRs 2 and 3 go live.
