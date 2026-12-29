# Customer's Corner Plan

Agreed 2026-12-27. Customers can list their finished design so other people can buy it, and they earn commission on every sale. Four PRs. The off switch stays off until PR 4 is done.

Product costs and margins are the owner's call and are not part of this plan.

## Listing a design

- The owner of the design pays a one-time fee: $5 for apparel (t-shirt and hoodie), $2.50 for a poster, $2.50 for a canvas, or $8 for all three.
- They can list when they order, and later from their account.
- The fee is per design, whatever the quantity. Adding products later costs their normal price, never more than $8 in total.
- Paid with an order, codes and gift cards cover the fee, and it counts for creator commission and the $30 refer a friend minimum. From the account it is card only.
- The owner of the design fills in the brand, model, first name and optional year. The brand is suggested from the photo.
- Swear words, links and phone numbers are accepted, but the design then waits for staff.
- The fee is refunded only if the design never goes live. A full order refund includes a fee paid with that order.
- The owner of the design gets one email when it goes live, and the shop owner a short alert.
- Before paying, they confirm that the photo is theirs and that the shop can sell the design.
- The design goes live automatically once the fee is paid. Staff can take any design down.
- Any finished design from a paid order can be listed: AI artwork, approved designer artwork, designs first ordered on a mug, limited drop designs, and Etsy and manual orders.
- Listings from the old Shopify store are not part of this.

## The public page

- The car leads the title. The page shows the owner's first name and, if they want, their Instagram handle. It shows the artwork only, never the car photo.
- People browse by car brand.
- Buyers pick only the product, color and size. All garment colors are offered.
- Every item costs $3 less than the custom version. A design printed on both sides includes the usual $8 for the second side on t-shirts and hoodies.
- Google Shopping only gets designs that staff tick.

## Buying a design

- All discount codes and gift cards work, on top of the $3.
- There are no "Complete the set" offers for listed designs. That can be added later.
- A listed design lets the buyer add the discounted Motor Element tee.
- Buyers get the printed product only, never the artwork file.

## Taking a design down

- A full refund or a cancelled original order takes the listing down. A part refund doesn't.
- Anonymising a customer deletes their listings.
- New checkouts stop at once. Someone who finishes an already open payment still gets their item.
- The page and its pictures stop at once. Pictures already cached can show for up to 5 minutes.

## Commission

- The owner earns 10% on every sale, 30 days after delivery.
- They are paid by PayPal under the creator payout rules, or as store credit, which has no $25 minimum.
- The owner's link gives buyers 10% off that owner's designs only. It doesn't combine with other codes.
- Nothing is earned on own purchases.
- When a creator code is used, the design's owner earns on that item and the creator on the rest of the order.

Agreed 2026-12-28:

- The owner picks PayPal or store credit in their account and can switch at any time for money not paid out yet. Until they pick, the money waits and never expires.
- Store credit is automatic. Each ready sale adds to one credit code per owner, which never expires. After a later refund, unspent credit is taken back, and any spent part comes off the next earnings.
- An order with the owner's email or account earns nothing. If only the delivery address matches, the commission waits for staff.
- An owner who is also a creator gets two separate payouts, each with its own $25 minimum.
- The owner's link and other codes never add up. The bigger saving wins. Bundle prices on the buyer's own items stay.
- After a take-down, the owner keeps the commission on sales already paid. Staff can cancel a commission by hand.
- Part refunds are shared between all products by price.
- Customers whose design was listed by staff earn the same 10%.

## PR 1: Listings, public pages and admin

- [x] Listing data model, with row level security and an off switch.
- [x] Browse by brand, and a page per design with previews in every color and size.
- [x] Admin: list a design from a paid order, edit, take down, restore, and tick for Google Shopping.
- [x] Take-downs after refunds, cancellations and anonymising.

## PR 2: Buying a listed design

- [x] Add a listed design to the cart, with the price worked out on the server.
- [x] Checkout, and print files made with the same placement as the previews.
- [x] Save the listing on the order item.

## PR 3: Listing fees

- [x] Pay the fee with the order or later from the account.
- [x] Replace the free opt-in box, and add a "How it works" popup that never promises sales.
- [x] Let owners see and take down their own listings.

## PR 4: Owner links and commission

- [x] Owner links with 10% off.
- [x] Commission, store credit and payouts.
- [x] Google Shopping feed for ticked designs.

## Launch checklist

Do these in order, once all four PRs are live and their SQL has been applied.

1. Check that the Stripe live webhook sends `charge.dispute.created` and `charge.dispute.closed`, that gift card spending is on (owners can't use store credit without it), and that `ADMIN_ALERT_EMAIL` is set.
2. Publish the approved privacy policy and terms wording.
3. List the first designs, and tick the ones that should be on Google Shopping.
4. Turn the shop on at `/admin/customers-corner/listings`.
5. Check a listed design, an owner's link and `/feeds/google-shopping.xml` on the live site, without buying anything. The feed can take an hour to update.
6. Set `LISTING_ON_PRODUCT_PAGES` in `lib/customersCorner/fees.ts` to `true` and deploy, so product pages offer a listing.

After launch, look at `/admin/customers-corner/payouts` when the monthly list arrives, and whenever an email says a sale needs a review.

## Publishing a paid listing

Apply `20261229012931_publish_corner_fee.sql` before deploying the updated app. The service-only `publish_corner_fee` function checks the attempt and remaining payment under a row lock, then publishes the design or extends its products and records the fee as live in one transaction. Order eligibility is enforced by the existing listing trigger. A failed preview upload returns a staff approval to review. An interrupted approval remains paid so the normal sweep can retry it. Unused previews are handled by the existing preview sweep.
