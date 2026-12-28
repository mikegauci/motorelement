import Link from "next/link";
import { GoogleShoppingTick, ListingStatusButton } from "@/components/admin/customersCorner/ListingControls";
import { GiftCardSwitchPanel } from "@/components/admin/giftCards/GiftCardSwitchPanel";
import { formatCents, formatDate } from "@/components/admin/orders/format";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { buttonClass } from "@/components/admin/ui/classes";
import { Section } from "@/components/admin/ui/Detail";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { ListToolbar } from "@/components/admin/ui/ListToolbar";
import { Pagination } from "@/components/admin/ui/Pagination";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { parseListParams, type SearchParams } from "@/lib/admin/list";
import { requireAdmin } from "@/lib/auth/admin";
import { carName } from "@/lib/customersCorner/brands";
import { feeCar } from "@/lib/customersCorner/feeEmails";
import { feeTotals, listFeesInReview } from "@/lib/customersCorner/listingFees";
import { listAdminListings, type AdminListing } from "@/lib/customersCorner/listings";
import {
  CARD_IMAGE_WIDTH,
  CORNER_ADMIN_PATH,
  coverPreview,
  LISTING_TYPE_LABELS,
  previewPath,
} from "@/lib/customersCorner/path";
import { getCornerSwitch } from "@/lib/customersCorner/settings";

export const dynamic = "force-dynamic";

const STATUSES = [
  { value: "live", label: "Live" },
  { value: "taken_down", label: "Taken down" },
];

const columns: Column<AdminListing>[] = [
  {
    key: "preview",
    header: "Design",
    cell: (row) => (
      <Link href={`${CORNER_ADMIN_PATH}/${row.id}`} className="flex items-center gap-4">
        {row.status === "live" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={previewPath(row.slug, coverPreview(row), CARD_IMAGE_WIDTH)}
            alt=""
            width={72}
            height={72}
            loading="lazy"
            className="h-[72px] w-[72px] shrink-0 bg-white object-cover"
          />
        ) : (
          <span className="flex h-[72px] w-[72px] shrink-0 items-center justify-center border border-border text-center text-xs text-muted">
            No picture
          </span>
        )}
        <span className="min-w-0">
          <span className="block font-bold underline decoration-border underline-offset-4">{carName(row)}</span>
          <span className="block text-muted">
            {row.first_name}
            {row.instagram && ` · @${row.instagram}`}
          </span>
        </span>
      </Link>
    ),
  },
  {
    key: "types",
    header: "Sold as",
    className: "text-muted",
    cell: (row) => row.product_types.map((type) => LISTING_TYPE_LABELS[type]).join(", "),
  },
  { key: "created", header: "Listed", className: "whitespace-nowrap text-muted", cell: (row) => formatDate(row.created_at) },
  {
    key: "status",
    header: "Status",
    cell: (row) =>
      row.status === "live" ? (
        <StatusBadge tone="success">Live</StatusBadge>
      ) : (
        <StatusBadge>{row.taken_down_reason === "order" ? "Order refunded or cancelled" : "Taken down"}</StatusBadge>
      ),
  },
  {
    key: "google",
    header: "Google Shopping",
    cell: (row) => <GoogleShoppingTick id={row.id} name={carName(row)} enabled={row.google_shopping} />,
  },
  { key: "actions", header: "", cell: (row) => <ListingStatusButton id={row.id} live={row.status === "live"} /> },
];

export default async function AdminCornerListingsPage({
  searchParams: pendingSearchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const searchParams = await pendingSearchParams;
  await requireAdmin();
  const params = parseListParams(searchParams, {
    sortable: [],
    defaultSort: { column: "created_at", ascending: false },
    filters: { status: STATUSES.map(({ value }) => value) },
  });
  const result = await Promise.all([listAdminListings(params), getCornerSwitch(), listFeesInReview(), feeTotals()]).then(
    ([list, setting, review, totals]) => ({ ...list, setting, review, totals }),
    (failure: Error) => ({ error: failure.message })
  );

  return (
    <AdminPage
      title="Listed designs"
      description="Customers' designs that other people can buy in Customer's Corner."
      actions={
        <Link href={`${CORNER_ADMIN_PATH}/new`} className={buttonClass.primary}>
          List a design
        </Link>
      }
    >
      {"error" in result ? (
        <AdminError message={result.error} />
      ) : (
        <>
          <div className="mb-6">
            <GiftCardSwitchPanel name="corner" setting={result.setting} />
          </div>
          {result.review.length > 0 && (
            <div className="mb-6">
              <Section title="Paid designs to look at" description="These wait here until you list them or turn them down.">
                <ul className="divide-y divide-border">
                  {result.review.map((fee) => (
                    <li key={fee.id} className="flex flex-wrap items-center justify-between gap-3 py-3 font-body text-sm">
                      <span className="min-w-0">
                        <span className="block break-words font-bold text-white">{feeCar(fee)}</span>
                        <span className="block text-muted">{fee.reason}</span>
                      </span>
                      <Link href={`${CORNER_ADMIN_PATH}/review/${fee.id}`} className={buttonClass.secondary}>
                        Look at it
                      </Link>
                    </li>
                  ))}
                </ul>
              </Section>
            </div>
          )}
          {result.totals.length > 0 && (
            <p className="mb-3 max-w-3xl font-body text-sm text-white">
              Listing fees:{" "}
              {result.totals
                .map(({ paid_with, amount }) => `${formatCents(amount)} ${paid_with === "order" ? "with orders" : "from accounts"}`)
                .join(", ")}
              .{" "}
              <span className="text-muted">
                Fees paid with an order are part of that order&apos;s total. Fees paid from an account aren&apos;t in revenue or profit.
              </span>
            </p>
          )}
          <p className="mb-6 max-w-3xl font-body text-sm text-muted">
            Designs ticked for Google Shopping are in the product feed while they&apos;re live and the shop is on. Google can take a few days to show a change.
          </p>
          <ListToolbar searchPlaceholder="Search car, owner or handle" filters={[{ key: "status", label: "Status", options: STATUSES }]} />
          <DataTable
            columns={columns}
            rows={result.rows}
            rowKey={(row) => row.id}
            pathname={CORNER_ADMIN_PATH}
            searchParams={searchParams}
            sort={params.sort}
            emptyMessage={params.q || params.filters.status ? "No designs match." : "No designs are listed yet."}
          />
          <Pagination
            page={params.page}
            pageSize={params.pageSize}
            total={result.total}
            pathname={CORNER_ADMIN_PATH}
            searchParams={searchParams}
          />
        </>
      )}
    </AdminPage>
  );
}
