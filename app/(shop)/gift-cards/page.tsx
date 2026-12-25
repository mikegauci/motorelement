import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container } from "@/components/ui/Container";
import { GiftCardForm } from "@/components/shop/giftCards/GiftCardForm";
import { GIFT_CARD_BALANCE_PATH, GIFT_CARDS_PATH } from "@/lib/giftCards/options";
import { giftCardAccess } from "@/lib/giftCards/sales";
import { pageMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const metadata = pageMetadata({
    title: "Digital Gift Cards | Motor Element",
    description:
      "Send a Motor Element gift card by email, now or on a date you choose. From $10 to $250, and it never expires.",
    path: GIFT_CARDS_PATH,
    image: { url: "/images/gift-card.jpg", width: 1200, height: 750, alt: "Motor Element gift card with a red bow" },
  });
  return (await giftCardAccess()) === "open" ? metadata : { ...metadata, robots: { index: false, follow: false } };
}

export default async function GiftCardsPage() {
  const access = await giftCardAccess();
  if (access === "closed") notFound();

  return (
    <div className="bg-void py-12 md:py-20">
      <Container>
        {access === "staff" && (
          <p role="status" className="mb-8 border border-yellow-500/40 bg-yellow-900/20 px-4 py-3 text-sm text-yellow-200">
            Gift card sales are closed to customers here. Only signed-in staff can see this page and buy a card.
          </p>
        )}
        <h1 className="font-heading text-[44px] leading-none text-white md:text-display">Give a gift card</h1>
        <p className="mb-10 mt-4 max-w-2xl text-base leading-relaxed text-white/80 md:mb-14">
          They pick the car, the product and the design. It works on everything we sell, never expires, and anything left
          over stays on the card.{" "}
          <Link href={GIFT_CARD_BALANCE_PATH} className="text-white underline hover:text-ignition">
            Already have one? Check the balance
          </Link>
          .
        </p>
        <GiftCardForm />
      </Container>
    </div>
  );
}
