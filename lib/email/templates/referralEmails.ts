import { button, formatPrice, mutedParagraph, paragraph, renderLayout, siteUrl } from "../layout";
import { REFERRAL_CREDIT, REFERRAL_PERCENT_OFF, REFERRAL_TERMS } from "../../referrals/terms";
import { codeLine, marketingFooterHtml, marketingFooterText, plainLink, savedCodeUrl } from "./marketingEmails";

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

interface Content {
  subject: string;
  preheader: string;
  heading: string;
  intro: string[];
  code?: string;
  next: string;
  action: { label: string; url: string };
  note: string;
  reason: string;
  unsubscribeUrl: string;
}

function render({ subject, preheader, heading, intro, code, next, action, note, reason, unsubscribeUrl }: Content) {
  return {
    subject,
    html: renderLayout({
      preheader,
      heading,
      bodyHtml: [
        ...intro.map(paragraph),
        code ? codeLine(code) : "",
        paragraph(next),
        button(action.label, action.url),
        plainLink(action.url),
        mutedParagraph(note),
      ].join(""),
      footerHtml: marketingFooterHtml(unsubscribeUrl, reason),
    }),
    text:
      [heading, ...intro, ...(code ? [code] : []), next, `${action.label}: ${action.url}`, note].join("\n\n") +
      marketingFooterText(unsubscribeUrl, reason),
  };
}

export function renderReferralOfferEmail(data: { code: string; expiresAt: Date; unsubscribeUrl: string }) {
  const expires = DATE_FORMAT.format(data.expiresAt);
  return render({
    subject: `Your ${REFERRAL_PERCENT_OFF}% code from a friend: ${data.code}`,
    preheader: `${REFERRAL_PERCENT_OFF}% off your first order until ${expires}.`,
    heading: `${REFERRAL_PERCENT_OFF}% off your first order`,
    intro: [
      `A friend shared Motor Element with you, so here's ${REFERRAL_PERCENT_OFF}% off your first order. The code works once, until ${expires}, and can't be combined with other codes.`,
    ],
    code: data.code,
    next: "Open the shop with the button below and the code is added at checkout for you. Use this email address when you order.",
    action: { label: "Open the shop", url: savedCodeUrl(data.code) },
    note: "Didn't ask for this? You can ignore it. We won't add you to our mailing list.",
    reason: "You're getting this because this address was entered on a friend's referral page on motorelement.com.",
    unsubscribeUrl: data.unsubscribeUrl,
  });
}

export function renderReferralRewardEmail(data: {
  code: string;
  amount: number;
  expiresAt: Date;
  unsubscribeUrl: string;
}) {
  const amount = formatPrice(data.amount);
  const expires = DATE_FORMAT.format(data.expiresAt);
  return render({
    subject: `You've earned ${amount} store credit`,
    preheader: `Your friend's order was delivered. Use your credit by ${expires}.`,
    heading: `Your ${amount} store credit`,
    intro: [
      `Your friend's first order has been delivered, so here's ${amount} to spend on products or shipping. Use it by ${expires}.`,
    ],
    code: data.code,
    next: "In your cart, open “Have a gift card or store credit?” and enter the code, or add it from your account.",
    action: { label: "Open your account", url: `${siteUrl()}/account` },
    note: "Keep this code private. Anyone who has it can spend the credit.",
    reason: "You're getting this because a friend ordered with your referral link on motorelement.com.",
    unsubscribeUrl: data.unsubscribeUrl,
  });
}

export function renderReferralInviteEmail(data: { firstName: string | null; url: string; unsubscribeUrl: string }) {
  return render({
    subject: `Give a friend ${REFERRAL_PERCENT_OFF}% off, get ${REFERRAL_CREDIT}`,
    preheader: "Your own link to share with friends who love their cars.",
    heading: `Give ${REFERRAL_PERCENT_OFF}%, get ${REFERRAL_CREDIT}`,
    intro: [
      data.firstName ? `Hi ${data.firstName},` : "Hi,",
      `Know someone who'd want their own car on a tee? They get ${REFERRAL_PERCENT_OFF}% off their first order with your link, and you get ${REFERRAL_CREDIT} store credit.`,
    ],
    next: "Copy the link below and send it to them.",
    action: { label: "Open your link", url: data.url },
    note: REFERRAL_TERMS,
    reason: "You're getting this because you ordered from motorelement.com and ticked the box for emails about offers.",
    unsubscribeUrl: data.unsubscribeUrl,
  });
}
