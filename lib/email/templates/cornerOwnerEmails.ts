import { OWNER_SHARE_PERCENT } from "../../customersCorner/fees";
import { OWNER_MINIMUM_PAYOUT, OWNER_PAYABLE_DAYS, OWNER_PAYPAL_LINK_DAYS } from "../../customersCorner/terms";
import { button, formatPrice, mutedParagraph, paragraph, renderLayout } from "../layout";
import { plainLink } from "./marketingEmails";

const REASON = "You're getting this because you have a design in Motor Element's Customer's Corner.";
const PAYPAL_WHEN = `We pay by PayPal at the start of each month once ${OWNER_MINIMUM_PAYOUT} is ready.`;

interface Content {
  subject: string;
  preheader: string;
  heading: string;
  body: string[];
  action?: { label: string; url: string };
  note?: string;
}

function render({ subject, preheader, heading, body, action, note }: Content) {
  return {
    subject,
    html: renderLayout({
      preheader,
      heading,
      bodyHtml: [
        ...body.map(paragraph),
        action ? button(action.label, action.url) + plainLink(action.url) : "",
        note ? mutedParagraph(note) : "",
      ].join(""),
      footerText: REASON,
    }),
    text: [heading, ...body, ...(action ? [`${action.label}: ${action.url}`] : []), ...(note ? [note] : []), REASON].join("\n\n"),
  };
}

export function renderOwnerSaleEmail({
  name,
  design,
  quantity,
  amount,
  chosen,
  accountUrl,
}: {
  name: string;
  design: string;
  quantity: number;
  amount: number;
  chosen: boolean;
  accountUrl: string;
}) {
  return render({
    subject: `Someone bought your ${design}: ${formatPrice(amount)} for you`,
    preheader: `Your ${OWNER_SHARE_PERCENT}% is ready ${OWNER_PAYABLE_DAYS} days after delivery.`,
    heading: "You made a sale",
    body: [
      `Hi ${name},`,
      `Someone bought ${quantity === 1 ? "an item" : `${quantity} items`} with your ${design} design. Your share is ${formatPrice(amount)}.`,
      `It's ready ${OWNER_PAYABLE_DAYS} days after the order is delivered. A refund lowers or cancels it.`,
      ...(chosen ? [] : ["Choose PayPal or store credit in your account, so we know how to pay you."]),
    ],
    action: { label: "See your earnings", url: accountUrl },
    note: "Sign in with this email address.",
  });
}

export function renderOwnerReadyEmail({
  name,
  method,
  amount,
  enough,
  accountUrl,
}: {
  name: string;
  method: "paypal" | "credit" | null;
  amount: number;
  enough: boolean;
  accountUrl: string;
}) {
  if (method === "credit") {
    return render({
      subject: `You have ${formatPrice(amount)} store credit`,
      preheader: "Your earnings from Customer's Corner were added.",
      heading: `${formatPrice(amount)} store credit`,
      body: [
        `Hi ${name},`,
        `We added your earnings from Customer's Corner to your store credit. You now have ${formatPrice(amount)} to spend, and it doesn't expire.`,
      ],
      action: { label: "Use your credit", url: accountUrl },
      note: "Sign in with this email address, then choose Use in cart.",
    });
  }
  return render({
    subject: `${formatPrice(amount)} from your designs is ready`,
    preheader: method ? PAYPAL_WHEN : "Choose PayPal or store credit.",
    heading: `${formatPrice(amount)} is ready`,
    body: [
      `Hi ${name},`,
      `You have ${formatPrice(amount)} ready from sales of your designs.`,
      method
        ? enough
          ? "We'll send it to your PayPal at the start of next month."
          : `${PAYPAL_WHEN} Smaller amounts carry over, or you can switch to store credit, which has no minimum.`
        : `Choose how you want it. ${PAYPAL_WHEN} Store credit has no minimum. The money waits until you choose.`,
    ],
    action: { label: method ? "See your earnings" : "Choose how to get paid", url: accountUrl },
    note: "Sign in with this email address.",
  });
}

export function renderOwnerPayoutEmail({
  name,
  amount,
  paypalEmail,
  accountUrl,
}: {
  name: string;
  amount: number;
  paypalEmail: string;
  accountUrl: string;
}) {
  return render({
    subject: `We sent you ${formatPrice(amount)}`,
    preheader: "Your Customer's Corner earnings are on their way by PayPal.",
    heading: `${formatPrice(amount)} sent`,
    body: [
      `Hi ${name},`,
      `We sent ${formatPrice(amount)} in US dollars to ${paypalEmail} by PayPal. This is your share of the sales of your designs.`,
    ],
    action: { label: "See your earnings", url: accountUrl },
    note: "Can't see it in PayPal? Reply to this email.",
  });
}

export function renderOwnerPaypalConfirmEmail({ paypalEmail, url }: { paypalEmail: string; url: string }) {
  return render({
    subject: "Confirm your PayPal email",
    preheader: "We won't send money there until you confirm.",
    heading: "Confirm your PayPal email",
    body: [
      `We got a request to send your Customer's Corner earnings to ${paypalEmail}. Nothing changes until you confirm.`,
    ],
    action: { label: "Check and confirm", url },
    note: `The link works for ${OWNER_PAYPAL_LINK_DAYS} days. Didn't ask for this? Don't confirm, and reply to this email.`,
  });
}

export function renderOwnerPaypalChangedEmail({ paypalEmail }: { paypalEmail: string }) {
  return render({
    subject: "Your PayPal email was saved",
    preheader: "Your next payout goes to this address.",
    heading: "Your PayPal email was saved",
    body: [`We'll send your Customer's Corner earnings to ${paypalEmail}.`],
    note: "Wasn't this you? Reply to this email straight away.",
  });
}
