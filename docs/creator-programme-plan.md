# Creator Programme Plan

Agreed 2026-12-25. Creators share a public code on Instagram or TikTok and earn cash commission. This is a full rollout, not a pilot. It is separate from refer a friend, whose codes are single-use and tied to one email. All three PRs are built.

Product costs and margins are the owner's call and are not part of this plan.

## Joining

- Anyone can apply on `/creators`, from any country PayPal can pay. The page is linked in the footer. The owner also contacts creators directly.
- The form asks for name, email, country, social handles, PayPal email, the code they want, and agreement to the terms.
- Staff approve each person, not the code. Guide: a public account, car content from the last 30 days, 1,000 followers or more, and age 18 or over. Staff can make exceptions.
- Creators pick their own code: 4 to 15 letters and numbers. Taken names, offensive names and names that look like the shop's other codes are refused by the form. The code goes live on approval.
- No free products.

## The code

- 15% off every order, for everyone, including returning customers and the creator.
- It never stacks with another code or with the bundle price.
- The creator's link saves the code for 30 days. The last creator's link wins.
- Leaked codes are not monitored.

## Commission

- 10% of what was paid for products, after discounts and before shipping, on every order that uses the code. Repeat orders count.
- On a bundle, the customer pays the bundle price and the creator still earns if their code was entered or saved.
- Nothing if another code is used, or if the order uses the creator's own email. There are no other checks for own orders.
- An order counts for a creator or for a refer a friend link, never both.
- The rates can change without notice. Existing orders keep the old rate.

## Payouts

- Commission is payable 30 days after delivery.
- The owner pays by PayPal in USD on the first Monday of the month, from $25. Smaller amounts carry over and don't expire.
- A refund reduces or cancels the commission. If it was already paid, it comes off the next payout. What can't be recovered is written off.
- Paused creators keep what they earned, and their code stops working. A creator who leaves is paid anything over $5. Breaking the rules, such as fake orders, loses the commission from those orders.
- PayPal details are changed by staff on request. The change takes effect once the creator confirms it from a link sent to their sign-up email, which works for 7 days. They then get a notice.
- Refunds come off products first, then shipping.
- Starting a payout fixes the amount and PayPal address. The owner sends the money, then marks it as paid. Refunds in between come off the next payout.
- If the carrier never reports delivery, staff mark the order as delivered by hand. The payouts page lists orders shipped more than 30 days ago with no delivery.
- Staff can cancel or restore the commission on one order, with a reason. A lost chargeback needs this; it isn't automatic.

## Personal data

- Staff can erase a paused creator. Their name, email, handles and PayPal address go. Payout amounts, dates and references, the country and the code stay, so the code can't be reused. Unpaid commission is dropped.
- Rejected applications are deleted after 6 months.

## Dashboard

- It lives at `/account/creator`, with a card on `/account` that only creators see. Creators sign in with a link sent to the email they applied with.
- Orders show the day, commission and status only, 20 to a page. All payouts are listed. The PayPal address is masked.
- Clicks are shown for the last 30 days and in total, with the day counting began. The same person can count more than once.
- Paused creators see everything, with the code marked as off. People who are waiting, rejected or erased see no dashboard.

## Emails

- To the creator: application received, approved or rejected, each order that earns commission (amount, total waiting and their link), payout sent, and PayPal details changed. None include customer details.
- To the owner: each application, and the monthly list of who to pay.

## PR 1: Apply and approve

- [x] `/creators` page and application form.
- [x] Admin page to approve, reject and pause creators.
- [x] Create the 15% code on approval, and a link that saves it for checkout, with and without a gift card.
- [x] Application emails and the owner alert.
- [x] An off switch for the whole programme, off by default.
- [x] Draft terms, including labelling posts as ads.

## PR 2: Commission and payouts

- [x] Record commission once per paid order, including bundles, safe when webhooks repeat or arrive out of order.
- [x] Handle refunds, and make commission payable 30 days after delivery.
- [x] Monthly payout list, "mark as paid" and payout history.
- [x] Email for each order and payout, and the monthly list to the owner.
- [x] Show commission as a cost in profit reports.

## PR 3: Creator dashboard

- [x] A page for signed-in creators with their code and link, clicks, orders, earnings and payouts, without customer details.
- [x] Sign-in links for active and paused creators who have never ordered.
- [x] Count clicks on creator links per day, without cookies or visitor data.
- [x] Links to the dashboard in the approval, order and payout emails.

## Launch

- Turn the programme on once all three PRs are live, so every sale is tracked from the first post.
- Have the terms and the tax treatment of payouts checked first.
- Add creator applications and payouts to the privacy policy. The owner approved the text on 2026-12-26; it goes into the site's content when they say so.
- Each PR needs its SQL shown and approved before it is applied to the live project.
