import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CornerShop } from "@/components/shop/corner/CornerShop";
import { brandName, carName, isCornerBrand, OTHER_BRAND } from "@/lib/customersCorner/brands";
import { cornerBrands, cornerListings } from "@/lib/customersCorner/listings";
import { brandPath, CORNER_PATH, listingPath, pageNumber } from "@/lib/customersCorner/path";
import { cornerAccess } from "@/lib/customersCorner/settings";
import { pageMetadata } from "@/lib/seo/metadata";
import { breadcrumbJsonLd, collectionPageJsonLd, serializeJsonLd } from "@/lib/seo/structuredData";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ brand: string }>; searchParams: Promise<{ page?: string | string[] }> };

function description(brand: string) {
  const cars = brand === OTHER_BRAND ? "Car" : brandName(brand);
  return `${cars} shirts, hoodies, posters and canvas prints designed by real owners from their own cars. Pick your color and size.`;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { brand } = await params;
  if (!isCornerBrand(brand)) notFound();
  const page = pageNumber((await searchParams).page);
  const name = brand === OTHER_BRAND ? "More Car" : brandName(brand);
  return pageMetadata({
    title: `${name} Shirts, Posters & Canvas by Car Owners | Motor Element`,
    description: description(brand),
    path: page > 1 ? `${brandPath(brand)}?page=${page}` : brandPath(brand),
  });
}

export default async function CornerBrandPage({ params, searchParams }: Props) {
  const { brand } = await params;
  const access = await cornerAccess();
  if (access === "closed" || !isCornerBrand(brand)) notFound();
  const page = pageNumber((await searchParams).page);
  const [{ listings, total }, brands] = await Promise.all([cornerListings(access, { brand, page }), cornerBrands(access)]);
  if (listings.length === 0) notFound();
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbJsonLd([
        { name: "Home", path: "/" },
        { name: "Customer's Corner", path: CORNER_PATH },
        { name: brandName(brand), path: brandPath(brand) },
      ]),
      collectionPageJsonLd({
        name: `${brandName(brand)} designs`,
        description: description(brand),
        path: brandPath(brand),
        items: listings.map((listing) => ({ name: carName(listing), path: listingPath(listing) })),
      }),
    ],
  };
  return (
    <>
      {access === "open" && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(graph) }} />
      )}
      <CornerShop access={access} brand={brand} brands={brands} listings={listings} total={total} page={page} />
    </>
  );
}
