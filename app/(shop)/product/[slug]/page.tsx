import { renderTime } from "@/lib/renderTime";
import { notFound } from "next/navigation";
import { unstable_noStore as noStore } from "next/cache";
import type { Metadata } from "next";
import { getActiveProducts, getProductBySlug } from "@/lib/supabase/queries/products";
import { getDropProductIds, getStorefrontDrop } from "@/lib/supabase/queries/drops";
import { getStorefrontImages, getStorefrontVariants } from "@/lib/supabase/queries/catalog";
import { buildProductOptions } from "@/lib/products/options";
import { productCopy, productMetaDescription } from "@/lib/shop/productContent";
import { examples } from "@/lib/shop/catalogExamples";
import { dropPhase } from "@/lib/drops/phase";
import { pageMetadata } from "@/lib/seo/metadata";
import { getProductReviewSummary, type ProductReviewSummary } from "@/lib/seo/productReviews";
import {
  dollars,
  GOOGLE_PRODUCT_CATEGORY,
  productImageUrls,
  productPageUrl,
  productVariants,
} from "@/lib/seo/productData";
import {
  breadcrumbJsonLd,
  offerPolicyNodes,
  offerPolicyRefs,
  organizationId,
  serializeJsonLd,
  SITE_NAME,
} from "@/lib/seo/structuredData";
import ProductPage from "@/components/shop/ProductPage";
import ProductCustomizer from "@/components/shop/customizer/ProductCustomizer";
import ProductInfoAccordion from "@/components/shop/product/ProductInfoAccordion";
import ProductHelpPanel from "@/components/shop/product/ProductHelpPanel";
import ShopTheRest from "@/components/shop/product/ShopTheRest";
import { ReviewsSection } from "@/components/shop/ReviewsSection";
import { CarLinks } from "@/components/cars/CarLinks";
import { Container } from "@/components/ui/Container";
import { promotedCars } from "@/lib/cars/promoted";
import { getPublishedReviews } from "@/lib/content/queries";
import { CustomizerProvider } from "@/components/shop/customizer/CustomizerContext";
import type { Product, ProductImage } from "@/types/product";
import type { ProductOptions } from "@/types/productOptions";

export const revalidate = 3600;

export function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params: pendingParams,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const params = await pendingParams;
  const { data: product } = await getProductBySlug(params.slug);
  if (!product) return { title: "Product not found | Motor Element", robots: { index: false } };

  const title = Object.hasOwn(examples, product.slug)
    ? `${product.name} from Your Photo | Motor Element`
    : `${product.name} | Custom Car Illustration | Motor Element`;
  const description = productMetaDescription(product.name);
  const { data: images } = await getStorefrontImages(product.id);
  const image = productImageUrls(product, images ?? [])[0];
  return pageMetadata({
    title,
    description,
    path: `/product/${product.slug}`,
    ...(image ? { image: { url: image, alt: product.name } } : {}),
  });
}

function productJsonLd(
  product: Product,
  options: ProductOptions | null,
  images: ProductImage[],
  reviews: ProductReviewSummary | null,
  available: boolean
) {
  const url = productPageUrl(product);
  const description = productMetaDescription(product.name);
  const brand = { "@type": "Brand", name: SITE_NAME };
  const variants = productVariants(product, options, images);
  const gallery = productImageUrls(product, images);
  const availability = available ? "https://schema.org/InStock" : "https://schema.org/OutOfStock";
  const offer = (price: number, offerUrl: string) => ({
    "@type": "Offer",
    url: offerUrl,
    price: dollars(price),
    priceCurrency: "USD",
    availability,
    itemCondition: "https://schema.org/NewCondition",
    seller: { "@id": organizationId() },
    ...offerPolicyRefs(product.type),
  });
  const rating = reviews
    ? {
        aggregateRating: {
          "@type": "AggregateRating",
          ratingValue: reviews.ratingValue,
          ratingCount: reviews.ratingCount,
          bestRating: 5,
          worstRating: 1,
        },
        review: reviews.reviews.map((review) => ({
          "@type": "Review",
          author: { "@type": "Person", name: review.authorName },
          datePublished: review.publishedAt,
          reviewBody: review.body,
          reviewRating: { "@type": "Rating", ratingValue: review.rating, bestRating: 5, worstRating: 1 },
        })),
      }
    : {};
  const category = GOOGLE_PRODUCT_CATEGORY[product.type].path;
  const hasColors = variants.some((variant) => variant.color);
  const hasSizes = variants.some((variant) => variant.size);
  const main =
    variants.length > 1
      ? {
          "@type": "ProductGroup",
          "@id": `${url}#product`,
          name: product.name,
          description,
          url,
          brand,
          category,
          productGroupID: product.slug,
          image: gallery,
          variesBy: [
            ...(hasColors ? ["https://schema.org/color"] : []),
            ...(hasSizes ? ["https://schema.org/size"] : []),
          ],
          ...rating,
          hasVariant: variants.map((variant) => ({
            "@type": "Product",
            sku: variant.sku,
            name: `${product.name} (${variant.title})`,
            description,
            ...(variant.image ? { image: variant.image } : {}),
            ...(variant.color ? { color: variant.color } : {}),
            ...(variant.size ? { size: variant.size } : {}),
            offers: offer(variant.price, variant.url),
          })),
        }
      : {
          "@type": "Product",
          "@id": `${url}#product`,
          name: product.name,
          description,
          url,
          sku: variants[0]?.sku ?? product.slug,
          brand,
          category,
          image: gallery,
          ...rating,
          offers: offer(variants[0]?.price ?? product.basePrice, url),
        };
  return {
    "@context": "https://schema.org",
    "@graph": [
      main,
      breadcrumbJsonLd([
        { name: "Home", path: "/" },
        { name: "Shop", path: "/products" },
        { name: product.name, path: `/product/${product.slug}` },
      ]),
      ...offerPolicyNodes(product.type),
    ],
  };
}

const REVIEWS_ANCHOR = "reviews";
const MIN_PRODUCT_REVIEWS = 3;

export default async function ProductDetailPage({
  params: pendingParams,
}: {
  params: Promise<{ slug: string }>;
}) {
  const params = await pendingParams;
  const { data: product } = await getProductBySlug(params.slug);
  if (!product) notFound();

  const [
    { data: variants },
    { data: images },
    { data: drop, error: dropError },
    { data: activeProducts },
    { data: dropIds },
    reviewSummary,
    publishedReviews,
    cars,
  ] = await Promise.all([
    getStorefrontVariants(product.id),
    getStorefrontImages(product.id),
    getStorefrontDrop(product.id),
    getActiveProducts(),
    getDropProductIds(),
    getProductReviewSummary(product.id, product.etsyListingIds ?? []),
    getPublishedReviews(),
    promotedCars(),
  ]);
  const productReviewIds = new Set(reviewSummary?.reviewIds ?? []);
  const productReviews = publishedReviews.filter((review) => productReviewIds.has(review.id));
  const pageReviews =
    productReviews.length >= MIN_PRODUCT_REVIEWS
      ? productReviews
      : [...productReviews, ...publishedReviews.filter((review) => !productReviewIds.has(review.id))];
  const hasPublishedReviews = pageReviews.length > 0;
  if (!variants || !images || dropError) noStore();
  const options = buildProductOptions(product, variants ?? []);
  const gallery = (images ?? []).map((image) => image.url);
  const galleryAlts = (images ?? []).map((image) => image.alt.trim());
  const otherProducts = (activeProducts ?? []).filter(
    (other) => other.id !== product.id && !dropIds?.has(other.id)
  );

  return (
    <CustomizerProvider
      lockedBackground={
        drop ? { src: drop.backgroundUrl, name: drop.backgroundLabel || "Drop" } : null
      }
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(
            productJsonLd(
              product,
              options,
              images ?? [],
              reviewSummary,
              !!options && (!drop || dropPhase(drop, renderTime()) === "live")
            )
          ),
        }}
      />
      <div className="min-h-screen bg-void pb-24 lg:pb-0">
        <ProductPage
          product={product}
          options={options}
          galleryImages={gallery}
          galleryAlts={galleryAlts}
          drop={drop}
          rating={
            reviewSummary
              ? { value: reviewSummary.ratingValue, count: reviewSummary.ratingCount }
              : null
          }
          reviewsHref={hasPublishedReviews ? `#${REVIEWS_ANCHOR}` : undefined}
        >
          <ProductCustomizer />
        </ProductPage>
        <ProductInfoAccordion type={product.type} />
        <ReviewsSection
          id={REVIEWS_ANCHOR}
          reviews={pageReviews}
          rating={
            reviewSummary
              ? { ratingValue: reviewSummary.ratingValue, ratingCount: reviewSummary.ratingCount }
              : undefined
          }
        />
        {!drop && cars.length > 0 && (
          <Container className="pt-12 md:pt-20">
            <CarLinks
              cars={cars}
              title="See one with your car"
              text="Finished artwork by model, with the photo angle that suits each one."
            />
          </Container>
        )}
        <ShopTheRest products={otherProducts} />
        <ProductHelpPanel
          productSlug={product.slug}
          sizingNote={productCopy(product.type).sizingNote}
        />
      </div>
    </CustomizerProvider>
  );
}
