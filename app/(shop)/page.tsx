import type { Metadata } from "next";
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
import { getProductBySlug } from "@/lib/supabase/queries/products";
import { siteUrl } from "@/lib/email/layout";
import { getStorefrontDrops } from "@/lib/supabase/queries/drops";
import LimitedDropsGrid from "@/components/shop/drops/LimitedDropsGrid";

const HOME_TITLE = "Custom Car T-Shirts & Apparel From Your Photo | Motor Element";
const HOME_DESCRIPTION =
  "Upload a photo of your car and get it illustrated on a premium tee, hoodie or mug. Free AI illustration, printed to order.";

export function generateMetadata(): Metadata {
  return {
    title: { absolute: HOME_TITLE },
    description: HOME_DESCRIPTION,
    alternates: { canonical: `${siteUrl()}/` },
    openGraph: {
      title: HOME_TITLE,
      description: HOME_DESCRIPTION,
      url: `${siteUrl()}/`,
      siteName: "Motor Element",
      type: "website",
      images: [{ url: `${siteUrl()}/images/gallery/t-shirt/lifestyle-nsx.jpg`, width: 1024, height: 1024 }],
    },
    twitter: {
      card: "summary_large_image",
      title: HOME_TITLE,
      description: HOME_DESCRIPTION,
    },
  };
}

export default async function HomePage() {
  const [builds, { data: tee }, { data: drops }] = await Promise.all([
    getGalleryBuilds(),
    getProductBySlug(PRIMARY_BUILD_SLUG),
    getStorefrontDrops(),
  ]);

  return (
    <>
      <HeroSection />
      <LimitedDropsGrid drops={drops ?? []} variant="home" />
      <GallerySection builds={builds} />
      <HowItWorksSection />
      <TrustStrip />
      <ReviewsSection />
      <FAQSection />
      <CTABanner />
      <HomeStickyCta fromPrice={tee?.basePrice ?? null} />
    </>
  );
}
