import {
  CREATOR_COMMISSION_PERCENT,
  CREATOR_LINK_DAYS,
  CREATOR_MINIMUM_PAYOUT,
  CREATOR_PAYABLE_DAYS,
  CREATOR_PERCENT_OFF,
  CREATORS_PATH,
} from "../../creators/terms";
import { button, mutedParagraph, paragraph, renderLayout, siteUrl } from "../layout";
import { codeLine, plainLink } from "./marketingEmails";

interface Content {
  subject: string;
  preheader: string;
  heading: string;
  body: string[];
  code?: string;
  next?: string[];
  action?: { label: string; url: string };
  note?: string;
}

const REASON = "You're getting this because you applied to be a Motor Element creator.";

function render({ subject, preheader, heading, body, code, next = [], action, note }: Content) {
  return {
    subject,
    html: renderLayout({
      preheader,
      heading,
      bodyHtml: [
        ...body.map(paragraph),
        code ? codeLine(code) : "",
        ...next.map(paragraph),
        action ? button(action.label, action.url) + plainLink(action.url) : "",
        note ? mutedParagraph(note) : "",
      ].join(""),
      footerText: REASON,
    }),
    text: [
      heading,
      ...body,
      ...(code ? [code] : []),
      ...next,
      ...(action ? [`${action.label}: ${action.url}`] : []),
      ...(note ? [note] : []),
      REASON,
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

export function renderCreatorApprovedEmail({ name, code, url }: { name: string; code: string; url: string }) {
  return render({
    subject: `You're in. Your code is ${code}`,
    preheader: `${CREATOR_PERCENT_OFF}% off for your followers, ${CREATOR_COMMISSION_PERCENT}% for you.`,
    heading: "Your code is live",
    body: [
      `Hi ${name},`,
      `Welcome aboard. Your followers get ${CREATOR_PERCENT_OFF}% off with this code, and you earn ${CREATOR_COMMISSION_PERCENT}% of what they pay for products.`,
    ],
    code,
    next: [
      `Say the code in your videos and put your link in your bio. The link adds the code for people and remembers it for ${CREATOR_LINK_DAYS} days.`,
      "Label every post as an ad, for example with #ad.",
    ],
    action: { label: "Open your link", url },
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
