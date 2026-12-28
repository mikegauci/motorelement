import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { CarDisclaimer } from "@/components/cars/CarTiles";
import { ListingOptions } from "@/components/shop/corner/ListingOptions";
import { StaffNote } from "@/components/shop/corner/StaffNote";
import { Container } from "@/components/ui/Container";
import { brandName, carName } from "@/lib/customersCorner/brands";
import { cornerListing, type CornerListing } from "@/lib/customersCorner/listings";
import {
  brandPath,
  CORNER_PATH,
  CORNER_PRODUCT_LABELS,
  coverPreview,
  listingPath,
  PAGE_IMAGE_WIDTH,
  previewPath,
  productsFor,
} from "@/lib/customersCorner/path";
import { linkedSlugs, savedOwnerLink } from "@/lib/customersCorner/ownerLink";
import { cornerProducts, type CornerProductOption } from "@/lib/customersCorner/products";
import { cornerAccess } from "@/lib/customersCorner/settings";
import { OWNER_LINK_PERCENT } from "@/lib/customersCorner/terms";
import { siteUrl } from "@/lib/email/layout";
import { captureServerError } from "@/lib/observability/server";
import { pageMetadata } from "@/lib/seo/metadata";
import { dollars, GOOGLE_PRODUCT_CATEGORY } from "@/lib/seo/productData";
import { breadcrumbJsonLd, offerPolicyNodes, offerPolicyRefs, serializeJsonLd, SITE_NAME } from "@/lib/seo/structuredData";
import { VARIANT_COLOR_PARAM, VARIANT_SIZE_PARAM } from "@/lib/shop/variantParams";

export const dynamic = "force-dynamic";

type Query = Record<string, string | string[] | undefined>;
type Props = { params: Promise<{ brand: string; slug: string }>; searchParams: Promise<Query> };

const loadListing = cache(async (slug: string) => {
  const access = await cornerAccess();
  const listing = access === "closed" ? null : await cornerListing(access, slug);
  return listing && access !== "closed" ? { access, listing } : null;
});

async function currentListing(params: Props["params"]) {
  const { brand, slug } = await params;
  const found = await loadListing(slug);
  if (!found) notFound();
  if (found.listing.brand !== brand) permanentRedirect(listingPath(found.listing));
  return found;
}

function productList(listing: CornerListing) {
  const labels = productsFor(listing.product_types).map((type) => CORNER_PRODUCT_LABELS[type]);
  return labels.length > 1 ? `${labels.slice(0, -1).join(", ")} & ${labels[labels.length - 1]}` : labels[0];
}

function describe(listing: CornerListing) {
  return `${carName(listing)} artwork made from ${listing.first_name}'s own car, printed to order. Available as ${productList(listing).toLowerCase()}.`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { listing } = await currentListing(params);
  const cover = coverPreview(listing);
  return pageMetadata({
    title: `${carName(listing)} ${productList(listing)} | Motor Element`,
    description: describe(listing),
    path: listingPath(listing),
    image: {
      url: previewPath(listing.slug, cover, PAGE_IMAGE_WIDTH),
      width: PAGE_IMAGE_WIDTH,
      height: PAGE_IMAGE_WIDTH,
      alt: `${CORNER_PRODUCT_LABELS[cover.type]} with artwork of a ${carName(listing)}`,
    },
  });
}

function jsonLd(listing: CornerListing, products: CornerProductOption[]) {
  const url = `${siteUrl()}${listingPath(listing)}`;
  const policies = new Map(products.flatMap(({ type }) => offerPolicyNodes(type)).map((node) => [node["@id"], node]));
  return {
    "@context": "https://schema.org",
    "@graph": [
      ...products.map(({ type, variants }) => {
        const prices = variants.map(({ price }) => price);
        return {
          "@type": "Product",
          "@id": `${url}#${type}`,
          name: `${carName(listing)} ${CORNER_PRODUCT_LABELS[type]}`,
          description: describe(listing),
          url: `${url}?product=${type}`,
          sku: `${listing.slug}-${type}`,
          brand: { "@type": "Brand", name: SITE_NAME },
          category: GOOGLE_PRODUCT_CATEGORY[type].path,
          image: `${siteUrl()}${previewPath(listing.slug, coverPreview(listing, type), PAGE_IMAGE_WIDTH)}`,
          offers: {
            "@type": "AggregateOffer",
            priceCurrency: "USD",
            lowPrice: dollars(Math.min(...prices)),
            highPrice: dollars(Math.max(...prices)),
            offerCount: variants.length,
            availability: "https://schema.org/InStock",
            ...offerPolicyRefs(type),
          },
        };
      }),
      breadcrumbJsonLd([
        { name: "Home", path: "/" },
        { name: "Customer's Corner", path: CORNER_PATH },
        { name: brandName(listing.brand), path: brandPath(listing.brand) },
        { name: carName(listing), path: listingPath(listing) },
      ]),
      ...Array.from(policies.values()),
    ],
  };
}

async function coveredByLink(slug: string) {
  try {
    const link = await savedOwnerLink();
    return link !== null && (await linkedSlugs(link, [slug])).length > 0;
  } catch (error) {
    await captureServerError(error, "customers_corner", { step: "owner_link" });
    return false;
  }
}

const text = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? null;

export default async function CornerListingPage({ params, searchParams }: Props) {
  const { access, listing } = await currentListing(params);
  const [products, query, linked] = await Promise.all([cornerProducts(listing), searchParams, coveredByLink(listing.slug)]);
  const name = carName(listing);
  return (
    <div className="bg-void pb-12 pt-7">
      {access === "open" && products.length > 0 && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd(listing, products)) }} />
      )}
      <Container>
        {access === "staff" && (
          <StaffNote>Customers can&apos;t see this page yet. You can buy this design to test it.</StaffNote>
        )}
        <nav aria-label="Breadcrumb" className="text-sm text-neutral-400">
          <ol className="flex flex-wrap gap-2">
            <li>
              <Link href={CORNER_PATH} className="hover:text-white">
                Customer&apos;s Corner
              </Link>
            </li>
            <li aria-hidden>/</li>
            <li>
              <Link href={brandPath(listing.brand)} className="hover:text-white">
                {brandName(listing.brand)}
              </Link>
            </li>
          </ol>
        </nav>
        <ListingOptions
          listing={listing}
          name={name}
          products={products}
          initial={{
            product: text(query.product),
            color: text(query[VARIANT_COLOR_PARAM]),
            size: text(query[VARIANT_SIZE_PARAM]),
          }}
          linkPercent={linked ? OWNER_LINK_PERCENT : null}
        />
        <CarDisclaimer />
      </Container>
    </div>
  );
}
