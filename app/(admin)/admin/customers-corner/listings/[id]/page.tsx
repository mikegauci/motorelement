import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { GoogleShoppingTick, ListingStatusButton } from "@/components/admin/customersCorner/ListingControls";
import { ListingForm } from "@/components/admin/customersCorner/ListingForm";
import { formatCents, formatDate } from "@/components/admin/orders/format";
import { AdminPage } from "@/components/admin/ui/AdminPage";
import { buttonClass } from "@/components/admin/ui/classes";
import { Panel, Row, Section } from "@/components/admin/ui/Detail";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { isUuid } from "@/lib/admin/list";
import { requireAdmin } from "@/lib/auth/admin";
import { carName } from "@/lib/customersCorner/brands";
import { getAdminListing } from "@/lib/customersCorner/listings";
import { designSales } from "@/lib/customersCorner/owners";
import {
  CARD_IMAGE_WIDTH,
  CORNER_ADMIN_PATH,
  CORNER_PRODUCT_LABELS,
  coverPreview,
  isApparel,
  listingPath,
  previewPath,
  productsFor,
} from "@/lib/customersCorner/path";
import { OWNER_PAYOUTS_PATH, ownerLinkPath } from "@/lib/customersCorner/terms";
import { siteUrl } from "@/lib/email/layout";

export const dynamic = "force-dynamic";

const REASONS = {
  staff: "Taken down by staff",
  order: "The order was refunded or cancelled",
  owner: "Taken down by the owner",
};

export default async function AdminCornerListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdmin();
  const listing = isUuid(id) ? await getAdminListing(id) : null;
  if (!listing) notFound();
  const sales = (await designSales()).find(({ listing_id }) => listing_id === listing.id);
  const name = carName(listing);
  const live = listing.status === "live";
  const previews = productsFor(listing.product_types).flatMap((type) => {
    const cover = coverPreview(listing, type);
    return isApparel(type) && listing.two_sided
      ? (["front", "back"] as const).map((side) => ({ ...cover, side }))
      : [cover];
  });

  return (
    <AdminPage
      title={name}
      description={
        <Link href={CORNER_ADMIN_PATH} className="inline-flex items-center gap-1 hover:text-white">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Listed designs
        </Link>
      }
      actions={
        <>
          {live && (
            <Link href={listingPath(listing)} target="_blank" className={buttonClass.secondary}>
              View page
            </Link>
          )}
          <ListingStatusButton id={listing.id} live={live} />
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          {live && (
            <Section title="Previews">
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                {previews.map((preview) => (
                  <li key={`${preview.type}-${preview.side}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={previewPath(listing.slug, preview, CARD_IMAGE_WIDTH)}
                      alt={`${CORNER_PRODUCT_LABELS[preview.type]}, ${preview.side}`}
                      width={CARD_IMAGE_WIDTH}
                      height={CARD_IMAGE_WIDTH}
                      loading="lazy"
                      className="aspect-square w-full bg-white object-cover"
                    />
                    <p className="mt-2 font-body text-xs text-muted">{CORNER_PRODUCT_LABELS[preview.type]}</p>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <Section title="Shown on the page">
            <ListingForm target={{ listingId: listing.id }} values={listing} />
          </Section>
        </div>
        <Panel title="Listing">
          <Row label="Status">
            {live ? <StatusBadge tone="success">Live</StatusBadge> : <StatusBadge>Taken down</StatusBadge>}
          </Row>
          {listing.taken_down_reason && <Row label="Why">{REASONS[listing.taken_down_reason]}</Row>}
          {listing.taken_down_at && <Row label="Taken down">{formatDate(listing.taken_down_at)}</Row>}
          <Row label="Listed">
            {formatDate(listing.created_at)} by {listing.listed_by === "owner" ? "the owner" : "staff"}
          </Row>
          <Row label="Order">
            <Link href={`/admin/orders/${listing.order_id}`} className="underline underline-offset-4">
              Open
            </Link>
          </Row>
          <Row label="Owner">
            {listing.customer_id ? (
              <Link href={`/admin/customers/${listing.customer_id}`} className="underline underline-offset-4">
                Open
              </Link>
            ) : (
              "No customer record"
            )}
          </Row>
          <Row label="Sold">{sales?.sold ?? 0}</Row>
          <Row label="Owner's commission">
            {sales ? (
              <Link href={`${OWNER_PAYOUTS_PATH}/${sales.owner_id}`} className="underline underline-offset-4">
                {formatCents(sales.earned)}
              </Link>
            ) : (
              formatCents(0)
            )}
          </Row>
          {live && (
            <Row label="Owner's link">
              <span className="break-all">{`${siteUrl()}${ownerLinkPath(listing.link_code)}`}</span>
            </Row>
          )}
          <Row label="Google Shopping">
            <GoogleShoppingTick id={listing.id} name={name} enabled={listing.google_shopping} />
          </Row>
        </Panel>
      </div>
    </AdminPage>
  );
}
