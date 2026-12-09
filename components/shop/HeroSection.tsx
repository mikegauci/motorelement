import { getImageProps } from "next/image";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import {
  HERO_CTA_ID,
  PRIMARY_BUILD_HREF,
  PRIMARY_BUILD_LABEL,
  primaryCtaClass,
  secondaryCtaClass,
} from "@/components/shop/homeCta";
import { getContent } from "@/lib/content/queries";
import type { ContentData } from "@/lib/content/schemas";

const MOBILE_MEDIA = "(max-width: 767px)";
const DESKTOP_MEDIA = "(min-width: 768px)";
function getHeroImages(hero: ContentData<"hero">) {
  const mobile = getImageProps({
    src: hero.mobileImage.src,
    alt: hero.alt,
    width: hero.mobileImage.width,
    height: hero.mobileImage.height,
    sizes: "100vw",
    quality: 60,
    priority: true,
  }).props;

  const desktop = getImageProps({
    src: hero.desktopImage.src,
    alt: hero.alt,
    width: hero.desktopImage.width,
    height: hero.desktopImage.height,
    sizes: "100vw",
    quality: 70,
    priority: true,
  }).props;

  return { mobile, desktop };
}

export async function HeroSection() {
  const hero = await getContent("hero");
  const { mobile, desktop } = getHeroImages(hero);

  return (
    <section className="relative overflow-hidden bg-void">
      <div className="relative aspect-square w-full md:absolute md:inset-0 md:aspect-auto">
        <picture>
          <source media={MOBILE_MEDIA} srcSet={mobile.srcSet} sizes={mobile.sizes} />
          <source media={DESKTOP_MEDIA} srcSet={desktop.srcSet} sizes={desktop.sizes} />
          <img
            {...desktop}
            alt={hero.alt}
            className="absolute inset-0 h-full w-full object-cover"
          />
        </picture>
        <div className="absolute inset-0 hidden bg-black/50 md:block" />
        <div className="absolute inset-0 hidden bg-gradient-to-r from-void via-void/50 to-transparent md:block" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-void via-void/70 to-transparent md:h-48 md:via-transparent" />
      </div>

      <Container className="relative z-10 -mt-14 pb-10 md:mt-0 md:flex md:min-h-[640px] md:items-center md:py-24 lg:min-h-screen lg:py-0">
        <div className="max-w-2xl">
          <h1>
            <span className="mb-3 block font-sub text-xs font-bold uppercase tracking-[0.2em] text-white/80 md:mb-5 md:text-sm">
              {hero.eyebrow}
              <span className="sr-only">: </span>
            </span>
            <span className="block font-heading text-[44px] italic leading-[0.95] sm:text-display md:text-hero">
              <span className="block text-white">{hero.line1}</span>
              <span className="block text-ignition">{hero.line2}</span>
              <span className="block text-white">{hero.line3}</span>
            </span>
          </h1>

          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-white/70 md:mt-8 md:text-base md:text-muted">
            {hero.body}
          </p>

          <div
            id={HERO_CTA_ID}
            className="mt-6 flex flex-col gap-3 sm:flex-row md:mt-10 md:gap-4"
          >
            <Link href={PRIMARY_BUILD_HREF} className={`${primaryCtaClass} w-full sm:w-auto`}>
              {PRIMARY_BUILD_LABEL}
            </Link>
            <Link
              href="#builds"
              className={`${secondaryCtaClass} hidden sm:inline-flex`}
            >
              SEE REAL BUILDS
            </Link>
          </div>

          {hero.note && (
            <p className="mt-3 font-sub text-xs font-bold uppercase tracking-widest text-muted md:mt-4">
              {hero.note}
            </p>
          )}
        </div>
      </Container>
    </section>
  );
}
