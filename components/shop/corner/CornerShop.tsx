import Link from "next/link";
import { CarDisclaimer } from "@/components/cars/CarTiles";
import { PRIMARY_BUILD_HREF, PRIMARY_BUILD_LABEL, primaryCtaClass, secondaryCtaClass } from "@/components/shop/homeCta";
import { Container } from "@/components/ui/Container";
import { brandName, carName, OTHER_BRAND } from "@/lib/customersCorner/brands";
import { LISTINGS_PER_PAGE, type CornerListing } from "@/lib/customersCorner/listings";
import {
  brandPath,
  CARD_IMAGE_WIDTH,
  CORNER_PATH,
  CORNER_PRODUCT_LABELS,
  coverPreview,
  isApparel,
  listingPath,
  previewPath,
  productsFor,
} from "@/lib/customersCorner/path";
import type { CornerAccess } from "@/lib/customersCorner/settings";
import { StaffNote } from "./StaffNote";

const EAGER_CARDS = 4;

function ListingCard({ listing, eager }: { listing: CornerListing; eager: boolean }) {
  const cover = coverPreview(listing);
  const name = carName(listing);
  return (
    <li className="min-w-0">
      <Link href={listingPath(listing)} className="group block focus-visible:outline-offset-4">
        <span className="block aspect-square overflow-hidden bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewPath(listing.slug, cover, CARD_IMAGE_WIDTH)}
            alt={`${CORNER_PRODUCT_LABELS[cover.type]} with artwork of ${listing.first_name}'s ${name}`}
            width={CARD_IMAGE_WIDTH}
            height={CARD_IMAGE_WIDTH}
            loading={eager ? "eager" : "lazy"}
            className={`h-full w-full object-cover duration-300 motion-safe:transition-transform ${
              isApparel(cover.type) ? "scale-[1.35] motion-safe:group-hover:scale-[1.39]" : "motion-safe:group-hover:scale-[1.025]"
            }`}
          />
        </span>
        <span className="mt-4 block break-words font-heading text-2xl uppercase leading-none text-white md:text-[28px]">
          {name}
        </span>
        <span className="mt-2 block text-sm text-neutral-400">{listing.first_name}&apos;s car</span>
        <span className="mt-1 block text-sm text-neutral-400">
          {productsFor(listing.product_types)
            .map((type) => CORNER_PRODUCT_LABELS[type])
            .join(", ")}
        </span>
      </Link>
    </li>
  );
}

export function CornerShop({
  access,
  brand,
  brands,
  listings,
  total,
  page,
}: {
  access: Exclude<CornerAccess, "closed">;
  brand?: string;
  brands: { brand: string; listings: number }[];
  listings: CornerListing[];
  total: number;
  page: number;
}) {
  const base = brand ? brandPath(brand) : CORNER_PATH;
  const pages = Math.ceil(total / LISTINGS_PER_PAGE);
  const sorted = [...brands].sort(
    (a, b) => Number(a.brand === OTHER_BRAND) - Number(b.brand === OTHER_BRAND) || brandName(a.brand).localeCompare(brandName(b.brand))
  );
  const chip = (active: boolean) =>
    `inline-flex min-h-11 items-center gap-2 whitespace-nowrap border px-4 text-sm font-bold transition-colors ${
      active ? "border-ignition bg-ignition/10 text-white" : "border-border text-neutral-300 hover:border-white/40 hover:text-white"
    }`;

  return (
    <div className="bg-void py-10 md:py-16">
      <Container>
        {access === "staff" && <StaffNote>Customers still see the current Customer&apos;s Corner gallery.</StaffNote>}
        <h1 className="text-balance break-words font-heading text-[46px] uppercase leading-none text-white lg:text-7xl">
          {brand ? (brand === OTHER_BRAND ? "More cars" : `${brandName(brand)} designs`) : "Customer's Corner"}
        </h1>
        <p className="mt-4 max-w-[560px] leading-relaxed text-neutral-300">
          Artwork made from real owners&apos; cars. Find one like yours, then pick your color and size.
        </p>

        {sorted.length > 0 && (
          <nav aria-label="Car brands" className="-mx-6 mt-8 overflow-x-auto px-6 md:mx-0 md:px-0">
            <ul className="flex gap-2 md:flex-wrap">
              <li>
                <Link href={CORNER_PATH} aria-current={brand ? undefined : "page"} className={chip(!brand)}>
                  All cars
                </Link>
              </li>
              {sorted.map((entry) => (
                <li key={entry.brand}>
                  <Link
                    href={brandPath(entry.brand)}
                    aria-current={brand === entry.brand ? "page" : undefined}
                    className={chip(brand === entry.brand)}
                  >
                    {brandName(entry.brand)}
                    <span className="font-normal text-neutral-400">{entry.listings}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}

        {listings.length > 0 ? (
          <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 md:gap-x-6 lg:grid-cols-4">
            {listings.map((listing, index) => (
              <ListingCard key={listing.id} listing={listing} eager={index < EAGER_CARDS} />
            ))}
          </ul>
        ) : (
          <p className="mt-10 border border-border bg-obsidian p-6 text-neutral-300">
            {total === 0 && page === 1 ? "The first designs are on their way." : "There are no more designs on this page."}
          </p>
        )}

        {pages > 1 && (
          <nav aria-label="Pages" className="mt-12 flex flex-wrap items-center justify-between gap-4">
            {page > 1 ? (
              <Link href={page === 2 ? base : `${base}?page=${page - 1}`} rel="prev" className={secondaryCtaClass}>
                Newer
              </Link>
            ) : (
              <span />
            )}
            <span className="text-sm text-neutral-400">
              Page {page} of {pages}
            </span>
            {page < pages ? (
              <Link href={`${base}?page=${page + 1}`} rel="next" className={secondaryCtaClass}>
                Older
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}

        <section className="mt-16 flex flex-col items-start gap-6 border border-border bg-obsidian p-6 md:mt-24 md:flex-row md:items-center md:justify-between md:p-8">
          <h2 className="text-balance font-heading text-4xl uppercase leading-none text-white">Want your own car on it?</h2>
          <Link href={PRIMARY_BUILD_HREF} className={primaryCtaClass}>
            {PRIMARY_BUILD_LABEL}
          </Link>
        </section>
        <CarDisclaimer />
      </Container>
    </div>
  );
}
