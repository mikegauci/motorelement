import type { Metadata } from "next";
import { BrandStory, CarGifts } from "@/components/shop/HomeStories";
import { HeroSection } from "@/components/shop/HeroSection";
import { HowItWorksSection } from "@/components/shop/HowItWorksSection";
import { TrustStrip } from "@/components/shop/TrustStrip";
import { GallerySection } from "@/components/shop/GallerySection";
import { ReviewsSection } from "@/components/shop/ReviewsSection";
import { FAQSection } from "@/components/shop/FAQSection";
import { CTABanner } from "@/components/shop/CTABanner";
import { HomeStickyCta } from "@/components/shop/HomeStickyCta";
import { PRIMARY_BUILD_SLUG } from "@/components/shop/homeCta";
import { getGalleryBuilds } from "@/lib/shop/galleryBuilds";
import { HomeProducts } from "@/components/shop/HomeProducts";
import { getActiveProducts } from "@/lib/supabase/queries/products";
import { pageMetadata } from "@/lib/seo/metadata";
import { organizationJsonLd, serializeJsonLd, websiteJsonLd } from "@/lib/seo/structuredData";
import { getStorefrontDrops } from "@/lib/supabase/queries/drops";
import { HomeCars } from "@/components/cars/HomeCars";
import { promotedCars } from "@/lib/cars/promoted";
import { HomeGiftCards } from "@/components/shop/giftCards/GiftCardPromos";
import { giftCardsPromoted } from "@/lib/giftCards/sales";
import LimitedDropsGrid from "@/components/shop/drops/LimitedDropsGrid";

const HOME_TITLE = "Custom Car T-Shirts & Gifts from Your Photo | Motor Element";
const HOME_DESCRIPTION =
  "Turn your car photo into a custom T-shirt, hoodie, mug, poster or canvas print. Preview your artwork or design a personalised gift for a car enthusiast.";

export function generateMetadata(): Metadata {
  return pageMetadata({
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    path: "/",
    image: {
      url: "/images/gallery/t-shirt/lifestyle-nsx.jpg",
      width: 1024,
      height: 1024,
      alt: "T-shirt printed with a custom illustration of a Honda NSX",
    },
  });
}

export default async function HomePage() {
  const [builds, { data: products }, { data: drops }, giftCards, cars] = await Promise.all([
    getGalleryBuilds(),
    getActiveProducts(),
    getStorefrontDrops(),
    giftCardsPromoted(),
    promotedCars(),
  ]);

  const schema = {
    "@context": "https://schema.org",
    "@graph": [organizationJsonLd(), websiteJsonLd()],
  };

  const tee = products?.find((product) => product.slug === PRIMARY_BUILD_SLUG);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(schema) }}
      />
      <HeroSection />
      <HowItWorksSection />
      <HomeProducts products={products ?? []} />
      <HomeCars cars={cars} />
      <LimitedDropsGrid drops={drops ?? []} variant="home" />
      <CarGifts />
      {giftCards && <HomeGiftCards />}
      <GallerySection builds={builds} />
      <TrustStrip />
      <ReviewsSection rows={3} />
      <BrandStory />
      <FAQSection />
      <CTABanner />
      <HomeStickyCta fromPrice={tee?.basePrice ?? null} />
    </>
  );
}
