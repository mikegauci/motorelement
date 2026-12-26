import {
  CREATOR_COMMISSION_PERCENT,
  CREATOR_LINK_DAYS,
  CREATOR_MINIMUM_PAYOUT,
  CREATOR_PAYABLE_DAYS,
  CREATOR_PAYPAL_LINK_DAYS,
  CREATOR_PERCENT_OFF,
  CREATORS_PATH,
} from "../../creators/terms";
import { button, formatPrice, htmlParagraph, link as emailLink, mutedParagraph, paragraph, renderLayout, siteUrl } from "../layout";
import { codeLine, plainLink } from "./marketingEmails";

interface Content {
  subject: string;
  preheader: string;
  heading: string;
  body: string[];
  code?: string;
  next?: string[];
  link?: { label: string; url: string };
  action?: { label: string; url: string };
  note?: string;
  reason?: string;
}

const REASON = "You're getting this because you applied to be a Motor Element creator.";
const CREATOR_REASON = "You're getting this because you're a Motor Element creator.";

function render({ subject, preheader, heading, body, code, link, next = [], action, note, reason = REASON }: Content) {
  return {
    subject,
    html: renderLayout({
      preheader,
      heading,
      bodyHtml: [
        ...body.map(paragraph),
        code ? codeLine(code) : "",
        link ? htmlParagraph(`${link.label}: ${emailLink(link.url, link.url)}`) : "",
        ...next.map(paragraph),
        action ? button(action.label, action.url) + plainLink(action.url) : "",
        note ? mutedParagraph(note) : "",
      ].join(""),
      footerText: reason,
    }),
    text: [
      heading,
      ...body,
      ...(code ? [code] : []),
      ...(link ? [`${link.label}: ${link.url}`] : []),
      ...next,
      ...(action ? [`${action.label}: ${action.url}`] : []),
      ...(note ? [note] : []),
      reason,
    ].join("\n\n"),
  };
}

export function renderCreatorAppliedEmail({ name, code }: { name: string; code: string }) {
  return render({
    subject: "We got your creator application",
    preheader: "We'll look at your account and email you our answer.",
    heading: "Thanks for applying",
    body: [
      `Hi ${name},`,
      `We'll look at your account and email you our answer. We're holding the code ${code} for you, but it won't work until you're approved.`,
    ],
    note: "Didn't apply? Reply to this email and we'll delete the application.",
  });
}

export function renderCreatorApprovedEmail({
  name,
  code,
  url,
  dashboardUrl,
}: {
  name: string;
  code: string;
  url: string;
  dashboardUrl: string;
}) {
  return render({
    subject: `You're in. Your code is ${code}`,
    preheader: `${CREATOR_PERCENT_OFF}% off for your followers, ${CREATOR_COMMISSION_PERCENT}% for you.`,
    heading: "Your code is live",
    body: [
      `Hi ${name},`,
      `Welcome aboard. Your followers get ${CREATOR_PERCENT_OFF}% off with this code, and you earn ${CREATOR_COMMISSION_PERCENT}% of what they pay for products.`,
    ],
    code,
    link: { label: "Your link", url },
    next: [
      `Say the code in your videos and put your link in your bio. The link adds the code for people and remembers it for ${CREATOR_LINK_DAYS} days.`,
      "Label every post as an ad, for example with #ad.",
      "Your dashboard shows your clicks, orders and earnings. Sign in with this email address.",
    ],
    action: { label: "Open your dashboard", url: dashboardUrl },
    note: `Commission can be paid ${CREATOR_PAYABLE_DAYS} days after delivery. We pay by PayPal at the start of each month once you're owed ${CREATOR_MINIMUM_PAYOUT}. Full terms: ${siteUrl()}${CREATORS_PATH}#terms`,
  });
}

export function renderCreatorRejectedEmail({ name }: { name: string }) {
  return render({
    subject: "Your creator application",
    preheader: "An answer to your application.",
    heading: "Not this time",
    body: [
      `Hi ${name},`,
      "Thanks for applying to be a Motor Element creator. We've looked at your account, and it isn't the right fit for us at the moment.",
      "You're welcome to apply again later.",
    ],
  });
}

export function renderCreatorCommissionEmail({
  name,
  amount,
  pending,
  ready,
  url,
  dashboardUrl,
}: {
  name: string;
  amount: number;
  pending: number;
  ready: number;
  url: string | null;
  dashboardUrl: string;
}) {
  return render({
    subject: `Someone used your code: ${formatPrice(amount)} pending`,
    preheader: `You have ${formatPrice(pending)} pending in total.`,
    heading: `${formatPrice(amount)} pending`,
    body: [
      `Hi ${name},`,
      `Someone ordered with your code. Your commission is ${formatPrice(amount)}. It stays pending until ${CREATOR_PAYABLE_DAYS} days after the order is delivered, and a refund reduces or cancels it.`,
      `Total pending: ${formatPrice(pending)}. Ready to be paid: ${formatPrice(ready)}.`,
    ],
    link: url ? { label: "Your link", url } : undefined,
    action: { label: "Open your dashboard", url: dashboardUrl },
    note: `We pay by PayPal at the start of each month once ${CREATOR_MINIMUM_PAYOUT} is ready.`,
    reason: CREATOR_REASON,
  });
}

export function renderCreatorPayoutEmail({
  name,
  amount,
  paypalEmail,
  dashboardUrl,
}: {
  name: string;
  amount: number;
  paypalEmail: string;
  dashboardUrl: string;
}) {
  return render({
    subject: `We sent you ${formatPrice(amount)}`,
    preheader: "Your creator commission is on its way by PayPal.",
    heading: `${formatPrice(amount)} sent`,
    body: [
      `Hi ${name},`,
      `We sent ${formatPrice(amount)} in US dollars to ${paypalEmail} by PayPal. This is your creator commission. Thanks for sharing Motor Element.`,
    ],
    action: { label: "Open your dashboard", url: dashboardUrl },
    note: "Can't see it in PayPal? Reply to this email.",
    reason: CREATOR_REASON,
  });
}

export function renderCreatorPaypalConfirmEmail({ name, paypalEmail, url }: { name: string; paypalEmail: string; url: string }) {
  return render({
    subject: "Confirm your new PayPal email",
    preheader: "We won't change where we pay you until you confirm.",
    heading: "Confirm your new PayPal email",
    body: [
      `Hi ${name},`,
      `We got a request to send your commission to ${paypalEmail} from now on. Nothing changes until you confirm.`,
    ],
    action: { label: "Check and confirm", url },
    note: `The link works for ${CREATOR_PAYPAL_LINK_DAYS} days. Didn't ask for this? Don't confirm, and reply to this email.`,
    reason: CREATOR_REASON,
  });
}

export function renderCreatorPaypalChangedEmail({ name, paypalEmail }: { name: string; paypalEmail: string }) {
  return render({
    subject: "Your PayPal email was changed",
    preheader: "Your next payout goes to the new address.",
    heading: "Your PayPal email was changed",
    body: [`Hi ${name},`, `We'll send your next payout to ${paypalEmail}.`],
    note: "Wasn't this you? Reply to this email straight away.",
    reason: CREATOR_REASON,
  });
}
