# Creator Programme Plan

Agreed 2026-12-25. Creators share a public code on Instagram or TikTok and earn cash commission. It is separate from refer a friend, whose codes are single-use and tied to one email. Not built yet.

## Decisions

| Area | Decision |
|---|---|
| Who can join | Anyone can apply with their social handles. Staff approve each one |
| Follower offer | 15% off a first order |
| Commission | 10% for every creator, on products after the discount and before shipping |
| Tracking | A readable code, plus a link that applies it. The order counts only if the code is used |
| Payable | 30 days after delivery. Paid monthly once a creator is owed $25 |
| Payouts | PayPal, sent by hand and marked paid in admin |
| First version | A small pilot without a creator dashboard |

Product costs and margins are the owner's call and are not part of this plan.

## Proposed rules

- No commission on a creator's own orders.
- The code replaces other offers and never stacks with them.
- An order earns creator commission or a referral credit, never both.
- A refund reduces or cancels the commission. If it was already paid, the amount comes off the next payout.
- Creators label posts as ads, don't bid on the brand name and don't post codes on coupon sites.
- Staff can pause a creator. Their code stops working, and commission already earned is kept.
- An off switch for the whole programme, off by default.

## PR 1: Apply and approve

- [ ] `/creators` page with the offer, the terms and an application form: name, email, country, handles and PayPal email.
- [ ] Admin page to approve, reject and pause creators and to set their code.
- [ ] On approval, create the 15% first-order code and email the creator their code and link.
- [ ] Creator link that saves the code for checkout, with and without a gift card.

## PR 2: Commission and payouts

- [ ] Record commission once per paid order, safe when webhooks repeat or arrive out of order.
- [ ] Reduce or cancel it after refunds, and make it payable 30 days after delivery.
- [ ] Monthly payout list with the amount and PayPal email for each creator, and a "mark as paid" action with its history.
- [ ] Monthly email to each creator with their orders, earnings and payouts, without customer details.
- [ ] Show commission as a cost in profit reports.

## Before launch

- Have the programme terms and the tax treatment of payouts checked.
- Add creator applications and payouts to the privacy policy.
- Both PRs need new tables. Show the SQL and get approval before applying it to the live project.
