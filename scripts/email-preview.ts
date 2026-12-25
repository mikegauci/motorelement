import { existsSync, mkdirSync, writeFileSync } from "fs";
import { join, resolve } from "path";
import { Resend } from "resend";
import { emailFrom, emailReplyTo, siteUrl } from "../lib/email/layout";
import {
  ORDER_EMAIL_TYPES,
  renderOrderEmail,
  type OrderEmailData,
  type OrderEmailType,
} from "../lib/email/templates/orderEmails";
import {
  renderCheckoutRecoveryEmail,
  renderSavedDesignEmail,
} from "../lib/email/templates/marketingEmails";
import { renderGiftCardDelivery, renderGiftCardReceipt } from "../lib/email/templates/giftCardEmails";

const MARKETING_EMAIL_TYPES = [
  "checkout_recovery_1",
  "checkout_recovery_2",
  "saved_design_1",
  "saved_design_2",
] as const;
type MarketingEmailType = (typeof MARKETING_EMAIL_TYPES)[number];
const GIFT_CARD_EMAIL_TYPES = ["gift_card_delivery", "gift_card_receipt"] as const;
type GiftCardEmailType = (typeof GIFT_CARD_EMAIL_TYPES)[number];
type PreviewType = OrderEmailType | MarketingEmailType | GiftCardEmailType;
const PREVIEW_TYPES: PreviewType[] = [...ORDER_EMAIL_TYPES, ...MARKETING_EMAIL_TYPES, ...GIFT_CARD_EMAIL_TYPES];

const USAGE = `Usage:
  npm run email:preview -- [--out <dir>] [--only <type>]
  npm run email:preview -- --send <address> [--only <type>]

Writes every customer email as .html and .txt (default dir: .email-previews).
--send delivers each one to <address> with a [TEST] subject through RESEND_API_KEY.
Types: ${PREVIEW_TYPES.join(", ")}`;

function loadEnv() {
  const candidates = [process.env.ENV_FILE, ".env.local", ".env"].filter(
    (file): file is string => !!file
  );
  const file = candidates.find((candidate) => existsSync(candidate));
  if (file) process.loadEnvFile(file);
}

function argValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] : undefined;
}

function sampleData(type: OrderEmailType): OrderEmailData {
  const base = siteUrl();
  const designer = type === "designer_order_received";
  return {
    orderId: "4f9c2a1e-7b3d-4c55-9e21-0a8b6c4d2f10",
    orderNumber: 3298,
    customerName: "Alex Driver",
    total: designer ? 7797 : 6796,
    discount: null,
    shipping: { method: "express", amount: 1299 },
    items: [
      {
        name: "Classic Tee",
        size: "L",
        color: "Black",
        quantity: 1,
        lineTotal: designer ? 4499 : 3498,
        thumbnailUrl: `${base}/images/gallery/builds/mr2-after-1.jpg`,
        designer,
        designerPriority: designer,
        downloads: designer
          ? []
          : [
              { label: "Full design", url: `${base}/images/gallery/builds/mr2-after-1.jpg` },
              { label: "Car only", url: `${base}/images/gallery/builds/mr2-after-1.jpg` },
            ],
      },
      {
        name: "Pullover Hoodie",
        size: "M",
        color: "Grey",
        quantity: 1,
        lineTotal: 1999,
        thumbnailUrl: `${base}/images/gallery/builds/mustang-after-1.jpg`,
        designer: false,
        designerPriority: false,
        downloads: [],
      },
    ],
    shippingAddress: {
      name: "Alex Driver",
      line1: "12 Harbour Street",
      line2: "Flat 3",
      city: "Valletta",
      state: null,
      postalCode: "VLT 1234",
      country: "MT",
    },
    orderUrl: `${base}/order-confirmation?session_id=cs_test_sample`,
    tracking: {
      carrier: "DHL eCommerce",
      number: "GM6053402930001",
      url: "https://www.dhl.com/track?tracking-id=GM6053402930001",
    },
    refundAmount: designer ? 6498 : 5497,
  };
}

function renderMarketingSample(type: MarketingEmailType) {
  const base = siteUrl();
  const step = type.endsWith("_2") ? 2 : 1;
  const unsubscribeUrl = `${base}/unsubscribe?e=sample&t=sample`;
  const code =
    step === 2
      ? { code: "COMEBACK-7KQ2XM", percentOff: 10, expiresAt: new Date(Date.now() + 7 * 86400000) }
      : null;
  if (type.startsWith("checkout_recovery")) {
    return renderCheckoutRecoveryEmail({
      step,
      items: [
        {
          name: "Classic Tee",
          size: "L",
          color: "Black",
          quantity: 1,
          thumbnailUrl: `${base}/images/gallery/builds/mr2-after-1.jpg`,
        },
      ],
      recoveryUrl: "https://checkout.stripe.com/c/pay/cs_test_sample",
      code,
      unsubscribeUrl,
    });
  }
  return renderSavedDesignEmail({
    step,
    productName: "Classic Tee",
    mockupUrl: `${base}/images/gallery/builds/mustang-after-1.jpg`,
    designUrl: `${base}/product/custom-car-t-shirt?design=sample-token-1234567890`,
    linkExpiresAt: new Date(Date.now() + 30 * 86400000),
    code,
    unsubscribeUrl,
  });
}

function renderGiftCardSample(type: GiftCardEmailType) {
  const details = {
    reference: "GC-1001",
    amount: 7500,
    recipientName: "Sam",
    recipientEmail: "sam@example.com",
    senderName: "Alex",
    message: "Happy birthday!\nTime to get the E30 on a hoodie.",
    sendTime: "March 14, 2027 at 9:00 AM EDT",
    printUrl: `${siteUrl()}/gift-cards/print?t=sample`,
  };
  return type === "gift_card_delivery"
    ? renderGiftCardDelivery({ ...details, code: "ABCD-EFGH-JKMN-PQRS" })
    : renderGiftCardReceipt(details);
}

function renderPreview(type: PreviewType) {
  if ((GIFT_CARD_EMAIL_TYPES as readonly string[]).includes(type)) return renderGiftCardSample(type as GiftCardEmailType);
  return (MARKETING_EMAIL_TYPES as readonly string[]).includes(type)
    ? renderMarketingSample(type as MarketingEmailType)
    : renderOrderEmail(type as OrderEmailType, sampleData(type as OrderEmailType));
}

async function main() {
  loadEnv();
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log(USAGE);
    return;
  }

  const only = argValue(args, "--only") as PreviewType | undefined;
  if (only && !PREVIEW_TYPES.includes(only)) {
    throw new Error(`Unknown type ${only}\n\n${USAGE}`);
  }
  const types = only ? [only] : PREVIEW_TYPES;
  const sendTo = argValue(args, "--send");

  if (sendTo) {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) throw new Error("RESEND_API_KEY is not set");
    const resend = new Resend(apiKey);
    for (const type of types) {
      const email = renderPreview(type);
      const { data, error } = await resend.emails.send({
        from: emailFrom(),
        to: [sendTo],
        replyTo: emailReplyTo(),
        subject: `[TEST] ${email.subject}`,
        html: email.html,
        text: email.text,
      });
      if (error) throw new Error(`${type}: ${error.message}`);
      console.log(`sent ${type} → ${data?.id}`);
    }
    return;
  }

  const outDir = resolve(argValue(args, "--out") ?? ".email-previews");
  mkdirSync(outDir, { recursive: true });
  const links: string[] = [];
  for (const type of types) {
    const email = renderPreview(type);
    writeFileSync(join(outDir, `${type}.html`), email.html);
    writeFileSync(join(outDir, `${type}.txt`), `Subject: ${email.subject}\n\n${email.text}\n`);
    links.push(`<li><a href="${type}.html">${email.subject}</a> · <a href="${type}.txt">text</a></li>`);
  }
  writeFileSync(
    join(outDir, "index.html"),
    `<!DOCTYPE html><meta charset="utf-8"><title>Email previews</title><ul style="font-family:sans-serif;line-height:2">${links.join("")}</ul>`
  );
  console.log(`Wrote ${types.length} previews to ${outDir}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
