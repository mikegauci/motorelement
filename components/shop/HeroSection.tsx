import { getImageProps } from "next/image";
import Link from "next/link";
import { preload } from "react-dom";
import { Container } from "@/components/ui/Container";
import {
  HERO_CTA_ID,
  PRIMARY_BUILD_HREF,
  PRIMARY_BUILD_LABEL,
  primaryCtaClass,
  secondaryCtaClass,
} from "@/components/shop/homeCta";

const MOBILE_MEDIA = "(max-width: 767px)";
const DESKTOP_MEDIA = "(min-width: 768px)";
const HERO_ALT =
  "Custom Motor Element tee with an illustration of a red Honda NSX, made from the owner's photo";

function getHeroImages() {
  const mobile = getImageProps({
    src: "/images/gallery/t-shirt/lifestyle-nsx.jpg",
    alt: HERO_ALT,
    width: 1024,
    height: 1024,
    sizes: "100vw",
    quality: 70,
    priority: true,
  }).props;

  const desktop = getImageProps({
    src: "/images/hero-img2.jpg",
    alt: HERO_ALT,
    width: 1920,
    height: 1068,
    sizes: "100vw",
    quality: 70,
    priority: true,
  }).props;

  return { mobile, desktop };
}

export function HeroSection() {
  const { mobile, desktop } = getHeroImages();

  preload(mobile.src, {
    as: "image",
    imageSrcSet: mobile.srcSet,
    imageSizes: mobile.sizes,
    media: MOBILE_MEDIA,
    fetchPriority: "high",
  });
  preload(desktop.src, {
    as: "image",
    imageSrcSet: desktop.srcSet,
    imageSizes: desktop.sizes,
    media: DESKTOP_MEDIA,
    fetchPriority: "high",
  });

  return (
    <section className="relative overflow-hidden bg-void">
      <div className="relative aspect-square w-full md:absolute md:inset-0 md:aspect-auto">
        <picture>
          <source media={MOBILE_MEDIA} srcSet={mobile.srcSet} sizes={mobile.sizes} />
          <source media={DESKTOP_MEDIA} srcSet={desktop.srcSet} sizes={desktop.sizes} />
          <img
            {...desktop}
            alt={HERO_ALT}
            className="absolute inset-0 h-full w-full object-cover"
          />
        </picture>
        <div className="absolute inset-0 hidden bg-black/50 md:block" />
        <div className="absolute inset-0 hidden bg-gradient-to-r from-void via-void/50 to-transparent md:block" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-void via-void/70 to-transparent md:h-48 md:via-transparent" />
      </div>

      <Container className="relative z-10 -mt-14 pb-10 md:mt-0 md:flex md:min-h-[640px] md:items-center md:py-24 lg:min-h-screen lg:py-0">
        <div className="max-w-2xl">
          <h1 className="font-heading text-[44px] italic leading-[0.95] sm:text-display md:text-hero">
            <span className="block text-white">YOUR CAR.</span>
            <span className="block text-ignition">YOUR ART.</span>
            <span className="block text-white">YOUR STYLE.</span>
          </h1>

          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-white/70 md:mt-8 md:text-base md:text-muted">
            Premium custom car apparel designed by you, powered by AI, and
            delivered with brute force quality. JDM-inspired, built for the
            street.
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

          <p className="mt-3 font-sub text-xs font-bold uppercase tracking-widest text-muted md:mt-4">
            Free AI illustration included
          </p>
        </div>
      </Container>
    </section>
  );
}
