import Link from "next/link";
import { Container } from "@/components/ui/Container";
import {
  FINAL_CTA_ID,
  PRIMARY_BUILD_HREF,
  PRIMARY_BUILD_LABEL,
  primaryCtaClass,
  secondaryCtaClass,
} from "@/components/shop/homeCta";
import { getContent } from "@/lib/content/queries";

export async function CTABanner() {
  const content = await getContent("cta_banner");

  return (
    <section className="relative overflow-hidden bg-obsidian py-12 md:py-24">
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.02]">
        <span className="whitespace-nowrap font-heading leading-none text-white text-[17vw] select-none">
          MOTOR ELEMENT
        </span>
      </div>

      <Container size="narrow" className="relative z-10 text-center">
        <h2 className="font-heading text-[40px] leading-none text-white md:text-display lg:text-hero">
          {content.title}
        </h2>
        <p className="mx-auto mt-4 max-w-md text-[15px] leading-relaxed text-muted md:mt-6 md:text-base">
          {content.body}
        </p>
        <div
          id={FINAL_CTA_ID}
          className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:justify-center md:mt-10 md:gap-4"
        >
          <Link href={PRIMARY_BUILD_HREF} className={primaryCtaClass}>
            {PRIMARY_BUILD_LABEL}
          </Link>
          <Link href="/products" className={secondaryCtaClass}>
            BROWSE SHOP
          </Link>
        </div>
      </Container>
    </section>
  );
}
