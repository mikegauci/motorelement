import type { Metadata } from "next";
import { CornerGallery } from "@/components/shop/corner/CornerGallery";
import { CornerShop } from "@/components/shop/corner/CornerShop";
import { cornerBrands, cornerListings } from "@/lib/customersCorner/listings";
import { CORNER_PATH, listingPath, pageNumber } from "@/lib/customersCorner/path";
import { carName } from "@/lib/customersCorner/brands";
import { cornerAccess } from "@/lib/customersCorner/settings";
import { pageMetadata } from "@/lib/seo/metadata";
import { breadcrumbJsonLd, collectionPageJsonLd, serializeJsonLd } from "@/lib/seo/structuredData";

const GALLERY_TITLE = "Customer's Corner: Custom Car Artworks | Motor Element";
const GALLERY_DESCRIPTION =
  "Real cars, real owners. See custom car tees our customers designed from a photo of their own ride, and find out how to get your artwork featured.";
const SHOP_TITLE = "Customer's Corner: Car Shirts, Posters & Canvas by Car Owners | Motor Element";
const SHOP_DESCRIPTION =
  "Car shirts, hoodies, posters and canvas prints designed by real owners from their own cars. Find your brand, then pick your color and size.";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ page?: string | string[] }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const open = (await cornerAccess()) === "open";
  const page = open ? pageNumber((await searchParams).page) : 1;
  return pageMetadata({
    title: open ? SHOP_TITLE : GALLERY_TITLE,
    description: open ? SHOP_DESCRIPTION : GALLERY_DESCRIPTION,
    path: page > 1 ? `${CORNER_PATH}?page=${page}` : CORNER_PATH,
    image: {
      url: "/images/gallery/builds/mr2-after-1.jpg",
      width: 868,
      height: 650,
      alt: "Customer artwork of a Toyota MR2 with a retro neon skyline",
    },
  });
}

export default async function CustomersCornerPage({ searchParams }: Props) {
  const access = await cornerAccess();
  if (access === "closed") return <CornerGallery />;

  const page = pageNumber((await searchParams).page);
  const [{ listings, total }, brands] = await Promise.all([cornerListings(access, { page }), cornerBrands(access)]);
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbJsonLd([
        { name: "Home", path: "/" },
        { name: "Customer's Corner", path: CORNER_PATH },
      ]),
      collectionPageJsonLd({
        name: "Customer's Corner",
        description: SHOP_DESCRIPTION,
        path: CORNER_PATH,
        items: listings.map((listing) => ({ name: carName(listing), path: listingPath(listing) })),
      }),
    ],
  };
  return (
    <>
      {access === "open" && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(graph) }} />
      )}
      <CornerShop access={access} brands={brands} listings={listings} total={total} page={page} />
    </>
  );
}
