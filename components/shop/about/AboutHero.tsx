import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import {
  PRIMARY_BUILD_HREF,
  PRIMARY_BUILD_LABEL,
  primaryCtaClass,
  secondaryCtaClass,
} from "@/components/shop/homeCta";
import type { ContentData } from "@/lib/content/schemas";

export function AboutHero({ content }: { content: ContentData<"about"> }) {
  return (
    <section className="relative overflow-hidden bg-void">
      <div className="absolute inset-0">
        <Image
          src="/images/hero-img2.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover animate-about-hero-image"
        />
        <div className="absolute inset-0 bg-black/50" />
        <div className="absolute inset-0 md:bg-gradient-to-r from-void via-void/50 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-void to-transparent" />
      </div>

      <Container className="relative z-10 flex min-h-[70vh] items-end py-16 lg:min-h-[85vh] lg:items-center lg:py-24">
        <div className="max-w-2xl animate-about-fade-up">
          <p className="font-heading text-3xl text-white md:text-5xl">
            {content.heroBrand}
          </p>
          <h1 className="mt-4 font-heading text-display italic leading-[0.95] md:text-hero">
            <span className="block text-white">{content.heroLine1}</span>
            <span className="block text-ignition">{content.heroLine2}</span>
          </h1>
          <p className="mt-8 max-w-md text-base leading-relaxed text-muted">
            {content.heroBody}
          </p>
          <div className="mt-10 flex flex-col gap-3 sm:flex-row md:gap-4">
            <Link href={PRIMARY_BUILD_HREF} className={`${primaryCtaClass} w-full sm:w-auto`}>
              {PRIMARY_BUILD_LABEL}
            </Link>
            <Link href="#origin" className={`${secondaryCtaClass} w-full sm:w-auto`}>
              OUR STORY
            </Link>
          </div>
        </div>
      </Container>
    </section>
  );
}
