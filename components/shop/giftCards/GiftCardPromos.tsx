import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { primaryCtaClass } from "@/components/shop/homeCta";
import { GIFT_CARDS_PATH } from "@/lib/giftCards/options";
import { GiftCardFace } from "./GiftCardFace";

export function HomeGiftCards() {
  return (
    <section className="bg-void pt-12 md:pt-20">
      <Container className="grid items-center gap-8 md:grid-cols-2 md:gap-12">
        <div className="mx-auto w-full max-w-lg md:order-2">
          <GiftCardFace />
        </div>
        <div className="max-w-lg">
          <SectionLabel>Digital gift cards</SectionLabel>
          <h2 className="mt-2 text-balance font-heading text-4xl leading-none md:text-display">
            Let them pick the car
          </h2>
          <p className="mt-5 leading-relaxed text-neutral-300">
            No photo or size needed. Choose from $10 to $250, add a message, and we’ll email it today or on the date
            you pick. You can print it too, and it never expires.
          </p>
          <Link href={GIFT_CARDS_PATH} className={`${primaryCtaClass} mt-6 gap-3`}>
            Give a gift card <ArrowRight size={18} aria-hidden />
          </Link>
        </div>
      </Container>
    </section>
  );
}

export function GiftCardTile({ className = "" }: { className?: string }) {
  return (
    <Link
      href={GIFT_CARDS_PATH}
      className={`group flex flex-col focus-visible:outline-offset-4 ${className}`.trim()}
    >
      <div className="flex aspect-square items-center justify-center overflow-hidden bg-carbon p-[9%]">
        <GiftCardFace className="duration-300 motion-safe:transition-transform motion-safe:group-hover:scale-[1.025]" />
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-3">
        <h2 className="font-heading text-2xl lg:text-3xl">Digital Gift Card</h2>
        <span className="font-mono text-sm">$10 to $250</span>
      </div>
      <p className="mb-4 mt-2 max-w-lg text-sm leading-relaxed text-neutral-300">
        Emailed today or on a date you pick. They choose the car, the product and the design.
      </p>
      <span className="mt-auto flex items-center gap-2 font-sub text-sm font-bold uppercase tracking-widest text-redline">
        Give a gift card <ArrowRight size={16} className="motion-safe:transition-transform group-hover:translate-x-1" />
      </span>
    </Link>
  );
}
