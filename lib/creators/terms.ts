export const CREATORS_PATH = "/creators";
export const CREATOR_DASHBOARD_PATH = "/account/creator";
export const CREATOR_PERCENT_OFF = 15;
export const CREATOR_COMMISSION_PERCENT = 10;
export const CREATOR_LINK_DAYS = 30;
export const CREATOR_PAYABLE_DAYS = 30;
export const CREATOR_MINIMUM_PAYOUT = "$25";
export const CREATOR_MINIMUM_PAYOUT_CENTS = 2500;
export const CREATOR_LEAVING_MINIMUM_CENTS = 501;
export const CREATOR_LEAVING_MINIMUM = "$5";
export const CREATOR_PAYPAL_PATH = "/creators/paypal";
export const CREATOR_PAYPAL_LINK_DAYS = 7;

export const CREATOR_TERMS: { title: string; body: string }[] = [
  {
    title: "Who can join",
    body: "You must be 18 or over, run the accounts you apply with, and live somewhere PayPal can pay you. We decide who joins and may say no.",
  },
  {
    title: "Your code",
    body: `Your code takes ${CREATOR_PERCENT_OFF}% off products. It can't be combined with another code. In our cart, the customer gets your code or the bundle price, whichever saves more. If they type your code on the payment page instead, it also comes off the bundle price. You can use it yourself, but your own orders earn no commission.`,
  },
  {
    title: "What you earn",
    body: `You earn ${CREATOR_COMMISSION_PERCENT}% of what the customer pays for products, after discounts and before shipping, on every order that uses your code. If a bundle price is better than your code, the customer keeps the bundle price and you still earn, as long as your code was entered or saved from your link. If another code is used, or yours isn't, you earn nothing.`,
  },
  {
    title: "Links",
    body: `Your link saves your code for ${CREATOR_LINK_DAYS} days in the browser that opened it. If someone opens another creator's link later, that creator's code replaces yours.`,
  },
  {
    title: "Getting paid",
    body: `Commission can be paid ${CREATOR_PAYABLE_DAYS} days after delivery. We pay by PayPal in US dollars at the start of each month once you're owed ${CREATOR_MINIMUM_PAYOUT}. Smaller amounts carry over. We cover the sending fee, and you cover any currency conversion.`,
  },
  {
    title: "Refunds",
    body: "If an order is refunded, its commission is reduced or cancelled. If we've already paid it, it comes off your next payout.",
  },
  {
    title: "Your posts",
    body: "Say clearly in every post that it's an ad or that you earn commission, for example with #ad, and follow the rules where you live and on the platform. Be honest about the products. Only use photos and videos you have the right to use.",
  },
  {
    title: "Not allowed",
    body: "Don't run ads on our brand name, post your code on coupon sites, pretend to be Motor Element, send spam or place fake orders. Orders from breaking these rules earn nothing, and we may close your code.",
  },
  {
    title: "Changes and leaving",
    body: "We can change the discount, the commission or these terms, or pause your code, at any time and without notice. Orders already placed keep the old rate. You can leave whenever you like by emailing us, and we'll pay anything you're owed over $5.",
  },
  {
    title: "Tax",
    body: "You're an independent creator, not our employee or agent. You're responsible for reporting and paying tax on what you earn.",
  },
];
