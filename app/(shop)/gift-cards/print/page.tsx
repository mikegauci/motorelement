import type { Metadata } from "next";
import { GiftCardVisual } from "@/components/shop/giftCards/GiftCardVisual";
import { PrintButton } from "@/components/shop/giftCards/PrintButton";
import { siteUrl } from "@/lib/email/layout";
import { readGiftCardCode } from "@/lib/giftCards/balance";
import { formatGiftValue, GIFT_CARD_BALANCE_PATH } from "@/lib/giftCards/options";
import { verifyPrintToken } from "@/lib/giftCards/printLink";
import { getGiftCardPurchase } from "@/lib/giftCards/purchases";
import { SUPPORT_EMAIL } from "@/lib/shop/siteInfo";
import { getGiftCardSecrets } from "@/lib/supabase/queries/giftCards";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Print your gift card | Motor Element",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

async function loadCard(token: unknown) {
  const id = verifyPrintToken(token);
  const purchase = id ? await getGiftCardPurchase(id) : null;
  if (purchase?.status !== "paid" || !purchase.gift_card_id) return null;
  const { data: card, error } = await getGiftCardSecrets(purchase.gift_card_id);
  if (error) throw new Error(error);
  if (card?.status !== "active") return null;
  return { purchase, code: readGiftCardCode(card) };
}

export default async function PrintGiftCardPage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string | string[] }>;
}) {
  const loaded = await loadCard((await searchParams).t);
  if (!loaded) {
    return (
      <div className="mx-auto max-w-xl px-6 py-24 text-center">
        <h1 className="font-heading text-[44px] leading-none text-white md:text-display">Card not available</h1>
        <p className="mt-6 text-white/80">
          This link is incomplete, or the gift card is no longer active. Email {SUPPORT_EMAIL} if you need help.
        </p>
      </div>
    );
  }

  const { purchase, code } = loaded;
  const site = siteUrl().replace(/^https?:\/\//, "");

  return (
    <div data-print-only className="mx-auto max-w-xl px-6 py-12 md:py-20 print:max-w-[150mm] print:p-0 print:text-black">
      <h1 className="font-heading text-4xl text-white print:hidden">Print your gift card</h1>
      <p className="mb-8 mt-3 text-white/80 print:hidden">
        Keep this page private. Anyone with the code can use the balance.
      </p>
      <GiftCardVisual
        value={formatGiftValue(purchase.amount - purchase.amount_refunded)}
        recipientName={purchase.recipient_name}
        senderName={purchase.sender_name}
        code={code}
      />
      {purchase.message && (
        <p className="ph-no-capture mt-6 whitespace-pre-line break-words border-l-2 border-ignition pl-4 text-white/80 print:text-black">
          {purchase.message}
        </p>
      )}
      <ol className="mt-6 list-decimal space-y-1 pl-5 text-sm text-white/80 print:text-black">
        <li>Go to {site} and design something with a photo of your car.</li>
        <li>Enter the code at checkout.</li>
        <li>
          Anything left over stays on the card, and it never expires. Check the balance at {site}
          {GIFT_CARD_BALANCE_PATH}.
        </li>
      </ol>
      <div className="mt-8 print:hidden">
        <PrintButton />
      </div>
    </div>
  );
}
