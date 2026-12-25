import { button, escapeHtml, footerLink, link, htmlParagraph, mutedParagraph, paragraph, renderLayout, siteUrl } from "../layout";
import { CONFIRM_WITHIN_DAYS, formatReminderDay, reminderTitle, type ReminderDate } from "../../giftReminders/dates";
import { GIFT_CARDS_PATH } from "../../giftCards/options";
import { giftIdeasPath, orderByDay, TYPICAL_DELIVERY } from "../../shop/giftIdeas";
import { senderLine } from "./marketingEmails";

interface Action {
  label: string;
  url: string;
}

interface Content {
  subject: string;
  preheader: string;
  heading: string;
  body: string[];
  action: Action;
  second?: Action;
  note?: string;
  reason: string;
  manageUrl?: string;
}

const MANAGE_LABEL = "Change or stop your reminders";

function render({ subject, preheader, heading, body, action, second, note, reason, manageUrl }: Content) {
  return {
    subject,
    html: renderLayout({
      preheader,
      heading,
      bodyHtml: [
        ...body.map(paragraph),
        button(action.label, action.url),
        second ? htmlParagraph(link(second.label, second.url)) : "",
        note ? mutedParagraph(note) : "",
      ].join(""),
      footerHtml: [
        escapeHtml(reason),
        escapeHtml(senderLine()),
        ...(manageUrl ? [footerLink(MANAGE_LABEL, manageUrl)] : []),
      ].join("<br />"),
    }),
    text: [
      heading,
      ...body,
      `${action.label}: ${action.url}`,
      ...(second ? [`${second.label}: ${second.url}`] : []),
      ...(note ? [note] : []),
      "--",
      reason,
      senderLine(),
      ...(manageUrl ? [`${MANAGE_LABEL}: ${manageUrl}`] : []),
    ].join("\n\n"),
  };
}

export function renderReminderConfirmation({ url, pending }: { url: string; pending: boolean }) {
  const reason = "You're getting this because this address was entered in the gift reminder form on motorelement.com.";
  if (!pending) {
    return render({
      subject: "Your gift reminders",
      preheader: "You already have these reminders.",
      heading: "You're already set",
      body: ["You asked for reminders you already have, so nothing changed. Use the button to see, change or stop them."],
      action: { label: "See your reminders", url },
      note: "Keep this email private. Anyone with the link can change your reminders.",
      reason,
    });
  }
  return render({
    subject: "Confirm your gift reminders",
    preheader: "Check your dates and confirm. We won't send reminders until you do.",
    heading: "Confirm your gift reminders",
    body: [
      "Someone asked us to email gift reminders to this address. If that was you, check the dates and confirm them. We won't send any reminders until you do.",
    ],
    action: { label: "Check and confirm", url },
    note: `Not you? Ignore this email. No reminders will be sent, and the dates are deleted after ${CONFIRM_WITHIN_DAYS} days.`,
    reason,
  });
}

function timeLeft(days: number) {
  return days === 21 ? "in 3 weeks" : days === 14 ? "in 2 weeks" : `in ${days} days`;
}

export function renderGiftReminder({
  date,
  occursOn,
  daysLeft,
  early,
  giftCards,
  manageUrl,
}: {
  date: Pick<ReminderDate, "occasion" | "label">;
  occursOn: string;
  daysLeft: number;
  early: boolean;
  giftCards: boolean;
  manageUrl: string;
}) {
  const title = reminderTitle(date);
  const when = `${title} is on ${formatReminderDay(occursOn)}.`;
  const ideas = { label: "See gift ideas", url: `${siteUrl()}${giftIdeasPath(date.occasion)}` };
  const giftCard = { label: "Send a gift card", url: `${siteUrl()}${GIFT_CARDS_PATH}` };
  const shared = {
    subject: `${title} is ${timeLeft(daysLeft)}`,
    heading: `${title} is ${timeLeft(daysLeft)}`,
    reason: "You're getting this because you signed up for gift reminders on motorelement.com.",
    manageUrl,
  };

  if (date.occasion === "black_friday") {
    return render({
      ...shared,
      preheader: "A good time to plan your holiday gifts.",
      body: [
        when,
        `It's a good time to plan custom gifts for the holidays. Each one is made to order and usually arrives in ${TYPICAL_DELIVERY}, so find a photo of their car and get ahead of the December rush.`,
      ],
      action: ideas,
    });
  }
  if (early) {
    const orderBy = formatReminderDay(orderByDay(occursOn));
    return render({
      ...shared,
      preheader: `Order a custom gift by ${orderBy}.`,
      body: [
        when,
        "All you need is a photo of their car. We turn it into art on a tee, hoodie, mug, poster or canvas.",
        `Each gift is made to order and usually arrives in ${TYPICAL_DELIVERY}. Order by ${orderBy}, or sooner if you can, because delivery times vary.`,
      ],
      action: ideas,
    });
  }
  return render({
    ...shared,
    preheader: giftCards ? "Short on time? A gift card arrives by email." : "Order as soon as you can.",
    body: [
      when,
      `Printed gifts usually take ${TYPICAL_DELIVERY} to arrive, so one ordered today might be late.`,
      giftCards
        ? "A digital gift card is the safe choice. We email it right away or on the day you pick, you can print it, and they choose the car and the product."
        : "If you order today, you can show them a preview of the design on the day.",
    ],
    action: giftCards ? giftCard : ideas,
    second: giftCards ? { label: "Or see gift ideas", url: ideas.url } : undefined,
  });
}
