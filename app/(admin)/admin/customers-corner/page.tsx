import Image from "next/image";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { buildListHref, parseListParams, type SearchParams } from "@/lib/admin/list";
import {
  CORNER_REVIEW_STATUSES,
  listCornerItems,
  type CornerItem,
  type CornerReviewStatus,
} from "@/lib/supabase/queries/customersCorner";
import { signedPreviewUrl } from "@/lib/customersCorner/assets";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { Pagination } from "@/components/admin/ui/Pagination";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { CornerBuildActions } from "@/components/admin/customersCorner/CornerBuildActions";

const PATHNAME = "/admin/customers-corner";

const TAB_LABELS: Record<CornerReviewStatus, string> = {
  pending: "To review",
  approved: "Approved",
  featured: "Featured",
  rejected: "Rejected",
};

function Preview({ src, label }: { src: string | null; label: string }) {
  return (
    <figure className="flex flex-col gap-1">
      <div className="relative aspect-[4/5] overflow-hidden border border-border bg-carbon">
        {src ? (
          <Image
            src={src}
            alt={label}
            fill
            unoptimized
            sizes="(min-width: 1024px) 200px, 45vw"
            className="object-cover"
          />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center p-3 text-center font-body text-xs text-muted">
            No {label.toLowerCase()} saved
          </span>
        )}
      </div>
      <figcaption className="font-sub text-[11px] font-bold uppercase tracking-widest text-muted">
        {label}
      </figcaption>
    </figure>
  );
}

async function CornerCard({ item }: { item: CornerItem }) {
  const approved = item.build?.status === "approved" ? item.build : null;
  const photoSource = item.customization.cornerPhotoRef ?? item.customization.customerPhotoUrl;
  const mockupSource = item.customization.cornerMockupUrl ?? item.customization.thumbnailUrl;
  const photo = approved?.photoUrl ?? (await signedPreviewUrl(photoSource));
  const mockup = approved?.mockupUrl ?? mockupSource ?? null;
  const status = item.build?.status ?? "pending";

  return (
    <li className="flex flex-col gap-4 border border-border bg-obsidian p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {status === "pending" && <StatusBadge tone="warning">To review</StatusBadge>}
          {status === "approved" && <StatusBadge tone="success">Approved</StatusBadge>}
          {status === "rejected" && <StatusBadge tone="neutral">Rejected</StatusBadge>}
          {approved?.featured && <StatusBadge tone="progress">Featured</StatusBadge>}
        </div>
        <Link
          href={`/admin/orders?q=${item.orderId}`}
          className="font-mono text-xs text-muted underline-offset-4 hover:text-white hover:underline"
        >
          Order {item.orderId.slice(0, 8)}
        </Link>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Preview src={photo} label="Car photo" />
        <Preview src={item.illustrationUrl} label="Illustration" />
        <Preview src={mockup} label="Mockup" />
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 font-body text-xs">
        <dt className="text-muted">Product</dt>
        <dd className="text-white">
          {item.productName} · {item.illustrationMode === "designer" ? "Designer" : "AI"}
        </dd>
        <dt className="text-muted">Shown as</dt>
        <dd className="text-white">
          {approved ? `${approved.carLabel} · ${approved.firstName}` : "Not published"}
        </dd>
        <dt className="text-muted">Ordered</dt>
        <dd className="text-white">{new Date(item.orderedAt).toLocaleDateString()}</dd>
      </dl>
      <CornerBuildActions
        item={{
          itemId: item.itemId,
          defaultFirstName:
            item.build?.firstName ?? item.shippingName?.trim().split(/\s+/)[0] ?? "",
          carLabel: item.build?.carLabel ?? "",
          status,
          featured: !!approved?.featured,
          hasPhoto: !!(approved?.photoUrl ?? photoSource),
          hasMockup: !!(approved?.mockupUrl ?? mockupSource?.startsWith("http")),
        }}
      />
    </li>
  );
}

export default async function AdminCustomersCornerPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await requireAdmin();
  const params = parseListParams(searchParams, {
    pageSize: 12,
    sortable: ["created_at"],
    defaultSort: { column: "created_at", ascending: false },
    filters: { status: CORNER_REVIEW_STATUSES },
  });
  const active = (params.filters.status ?? "pending") as CornerReviewStatus;
  const { data, error } = await listCornerItems(params);

  return (
    <AdminPage
      title="Customer's Corner"
      description="Opted-in paid order items. Approve to publish on /customers-corner; feature to lead the homepage gallery."
      actions={
        <Link href="/customers-corner" target="_blank" className="font-sub text-xs font-bold uppercase tracking-widest text-muted hover:text-white">
          View public page
        </Link>
      }
    >
      <nav aria-label="Review status" className="mb-6 flex flex-wrap gap-2">
        {CORNER_REVIEW_STATUSES.map((status) => (
          <Link
            key={status}
            href={buildListHref(PATHNAME, {}, { status: status === "pending" ? null : status })}
            aria-current={active === status ? "page" : undefined}
            className={`border px-3 py-2 font-sub text-xs font-bold uppercase tracking-widest transition-colors ${
              active === status
                ? "border-ignition text-white"
                : "border-border text-muted hover:text-white"
            }`}
          >
            {TAB_LABELS[status]}
          </Link>
        ))}
      </nav>
      {error && <AdminError message={error} />}
      {data && data.rows.length === 0 && (
        <p className="font-body text-sm text-muted">
          {active === "pending"
            ? "Nothing to review. Opted-in builds appear here once the order is paid."
            : "No builds here yet."}
        </p>
      )}
      {data && data.rows.length > 0 && (
        <>
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.rows.map((item) => (
              <CornerCard key={item.itemId} item={item} />
            ))}
          </ul>
          <Pagination
            page={params.page}
            pageSize={params.pageSize}
            total={data.total}
            pathname={PATHNAME}
            searchParams={searchParams}
          />
        </>
      )}
    </AdminPage>
  );
}
