import { button, mutedParagraph, paragraph, renderLayout } from "../layout";
import { plainLink } from "./marketingEmails";

export function renderDesignListedEmail({
  name,
  car,
  types,
  url,
  accountUrl,
}: {
  name: string;
  car: string;
  types: string[];
  url: string;
  accountUrl: string;
}) {
  const heading = "Your design is live";
  const body = [
    `Hi ${name},`,
    `Your ${car} is now in Customer's Corner, where other people can buy it. It's sold as: ${types.join(", ")}.`,
    "Share the link with your friends and your car club.",
  ];
  const note = `Want it down? Sign in at ${accountUrl} with this email address and choose "Take down". Orders already paid will still be made, and the listing fee isn't refunded once a design has been live.`;
  const reason = "You're getting this because you paid to list your design with Motor Element.";
  return {
    subject: `Your ${car} is live in Customer's Corner`,
    html: renderLayout({
      preheader: "Other people can now buy your design.",
      heading,
      bodyHtml: [...body.map(paragraph), button("See your design", url), plainLink(url), mutedParagraph(note)].join(""),
      footerText: reason,
    }),
    text: [heading, ...body, `See your design: ${url}`, note, reason].join("\n\n"),
  };
}
