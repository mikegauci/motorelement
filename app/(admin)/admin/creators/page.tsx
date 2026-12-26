import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { parseListParams, type SearchParams } from "@/lib/admin/list";
import { countryName } from "@/lib/creators/countries";
import { creatorUrl } from "@/lib/creators/creators";
import { getCreatorSwitch } from "@/lib/creators/settings";
import {
  CREATOR_SORTABLE,
  CREATOR_STATUSES,
  listCreators,
  type CreatorSummary,
} from "@/lib/supabase/queries/creators";
import { CreatorActions } from "@/components/admin/creators/CreatorActions";
import { CREATOR_STATUS_LABELS, CreatorStatus } from "@/components/admin/creators/CreatorStatus";
import { GiftCardSwitchPanel } from "@/components/admin/giftCards/GiftCardSwitchPanel";
import { formatDate } from "@/components/admin/orders/format";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { ListToolbar } from "@/components/admin/ui/ListToolbar";
import { Pagination } from "@/components/admin/ui/Pagination";
import { buttonClass } from "@/components/admin/ui/classes";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";

export const dynamic = "force-dynamic";

const PATHNAME = "/admin/creators";

function Handle({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-white hover:text-ignition">
      {label}
    </a>
  );
}

const columns: Column<CreatorSummary>[] = [
  {
    key: "name",
    header: "Creator",
    sortKey: "name",
    cell: (row) => (
      <span className="flex flex-col">
        <Link href={`${PATHNAME}/${row.id}`} className="text-white underline hover:text-ignition">
          {row.name}
        </Link>
        <span className="text-xs text-muted">{row.email}</span>
        <span className="text-xs text-muted">{countryName(row.country)}</span>
      </span>
    ),
  },
  {
    key: "accounts",
    header: "Accounts",
    cell: (row) => (
      <span className="flex flex-col gap-1">
        {row.instagram && (
          <Handle href={`https://www.instagram.com/${row.instagram}`} label={`Instagram @${row.instagram}`} />
        )}
        {row.tiktok && <Handle href={`https://www.tiktok.com/@${row.tiktok}`} label={`TikTok @${row.tiktok}`} />}
      </span>
    ),
  },
  {
    key: "code",
    header: "Code",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-mono text-white">{row.code}</span>
        {row.status === "approved" && <span className="text-xs text-muted">{creatorUrl(row.code)}</span>}
      </span>
    ),
  },
  { key: "paypal", header: "PayPal", className: "text-muted", cell: (row) => row.paypal_email },
  {
    key: "status",
    header: "Status",
    cell: (row) => (
      <span className="flex flex-col items-start gap-1">
        <span className="flex flex-wrap gap-1">
          <CreatorStatus status={row.status} />
          {row.test_mode && <StatusBadge>Test</StatusBadge>}
        </span>
        {row.decided_by && <span className="text-xs text-muted">By {row.decided_by}</span>}
        {row.email_error && <span className="text-xs text-redline">Email not sent: {row.email_error}</span>}
      </span>
    ),
  },
  {
    key: "created_at",
    header: "Applied",
    sortKey: "created_at",
    className: "whitespace-nowrap text-muted",
    cell: (row) => formatDate(row.created_at),
  },
  {
    key: "actions",
    header: "",
    cell: (row) => (
      <CreatorActions id={row.id} code={row.code} status={row.status} emailFailed={row.email_error !== null} />
    ),
  },
];

export default async function AdminCreatorsPage({
  searchParams: pendingSearchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const searchParams = await pendingSearchParams;
  await requireAdmin();
  const params = parseListParams(searchParams, {
    sortable: CREATOR_SORTABLE,
    defaultSort: { column: "created_at", ascending: false },
    filters: { status: CREATOR_STATUSES },
  });
  const [{ data, error }, setting] = await Promise.all([
    listCreators(params),
    getCreatorSwitch().catch((failure: Error) => failure),
  ]);

  return (
    <AdminPage
      title="Creators"
      description="People who share a code on social media, and new applications."
      actions={
        <Link href={`${PATHNAME}/payouts`} className={buttonClass.secondary}>
          Payouts
        </Link>
      }
    >
      <div className="mb-6">
        {setting instanceof Error ? (
          <AdminError message={setting.message} />
        ) : (
          <GiftCardSwitchPanel name="creators" setting={setting} />
        )}
      </div>
      <ListToolbar
        searchPlaceholder="Name, email, handle or code"
        filters={[
          {
            key: "status",
            label: "Statuses",
            options: CREATOR_STATUSES.map((status) => ({ value: status, label: CREATOR_STATUS_LABELS[status].label })),
          },
        ]}
      />
      {error && <AdminError message={error} />}
      {data && (
        <>
          <DataTable
            columns={columns}
            rows={data.rows}
            rowKey={(row) => row.id}
            pathname={PATHNAME}
            searchParams={searchParams}
            sort={params.sort}
            emptyMessage="No creators match."
          />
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
