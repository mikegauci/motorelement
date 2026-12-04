import { HeroSection } from "@/components/shop/HeroSection";
import { HowItWorksSection } from "@/components/shop/HowItWorksSection";
import { TrustStrip } from "@/components/shop/TrustStrip";
import { GallerySection } from "@/components/shop/GallerySection";
import { ReviewsSection } from "@/components/shop/ReviewsSection";
import { FAQSection } from "@/components/shop/FAQSection";
import { CTABanner } from "@/components/shop/CTABanner";
import { HomeStickyCta } from "@/components/shop/HomeStickyCta";
import { getGalleryBuilds } from "@/lib/shop/galleryBuilds";

export default async function HomePage() {
  const builds = await getGalleryBuilds();

  return (
    <>
      <HeroSection />
      <GallerySection builds={builds} />
      <HowItWorksSection />
      <TrustStrip />
      <ReviewsSection />
      <FAQSection />
      <CTABanner />
      <HomeStickyCta />
    </>
  );
}
