import { RecordList, RecordLink } from "@/components/admin/ui/RecordNavigation";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin";
import { buildListHref, parseListParams, type SearchParams } from "@/lib/admin/list";
import {
  CONTACT_MESSAGE_OPEN_FILTER,
  CONTACT_MESSAGE_SORTABLE,
  CONTACT_MESSAGE_STATUSES,
  countNewContactMessages,
  listContactMessages,
} from "@/lib/supabase/queries/contactMessages";
import type { ContactMessage } from "@/types/customer";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { ListToolbar } from "@/components/admin/ui/ListToolbar";
import { Pagination } from "@/components/admin/ui/Pagination";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass } from "@/components/admin/ui/classes";
import { MESSAGE_STATUS_TONES } from "@/components/admin/customers/format";
import { formatDateTime } from "@/components/admin/orders/format";

export const dynamic = "force-dynamic";

const PATHNAME = "/admin/messages";

const columns: Column<ContactMessage>[] = [
  {
    key: "status",
    header: "Status",
    cell: (message) => (
      <StatusBadge tone={MESSAGE_STATUS_TONES[message.status]}>{message.status}</StatusBadge>
    ),
  },
  {
    key: "name",
    header: "From",
    sortKey: "name",
    cell: (message) => (
      <span className="flex flex-col">
        <span className={message.status === "new" ? "font-bold text-white" : "text-white"}>
          {message.name}
        </span>
        <span className="break-all font-mono text-xs text-muted">{message.email}</span>
      </span>
    ),
  },
  {
    key: "subject",
    header: "Message",
    cell: (message) => (
      <RecordLink id={message.id} className="group flex max-w-md flex-col">
        <span className="text-white group-hover:text-ignition">
          {message.subject || "No subject"}
          {message.orderNumber && (
            <span className="ml-2 font-mono text-xs text-muted">#{message.orderNumber}</span>
          )}
        </span>
        <span className="line-clamp-1 text-xs text-muted">{message.message}</span>
      </RecordLink>
    ),
  },
  {
    key: "created_at",
    header: "Received",
    sortKey: "created_at",
    className: "whitespace-nowrap text-muted",
    cell: (message) => formatDateTime(message.createdAt),
  },
];

export default async function AdminMessagesPage({
  searchParams: pendingSearchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const searchParams = await pendingSearchParams;
  await requireAdmin();
  const params = parseListParams(searchParams, {
    sortable: CONTACT_MESSAGE_SORTABLE,
    defaultSort: { column: "created_at", ascending: false },
    filters: { status: [CONTACT_MESSAGE_OPEN_FILTER, ...CONTACT_MESSAGE_STATUSES] },
  });
  const [{ data, error }, newCount] = await Promise.all([
    listContactMessages(params),
    countNewContactMessages(),
  ]);

  const query = buildListHref("", searchParams, {});
  const ids = data?.rows.map(row => row.id) ?? [];
  return (
    <AdminPage
      actions={
        <Link href="/admin/messages/replies" className={buttonClass.secondary}>
          Saved replies
        </Link>
      }
      title="Messages"
      description={
        data
          ? `${data.total} matching · ${newCount} new · from the contact form`
          : undefined
      }
    >
      <ListToolbar
        searchPlaceholder="Name, email, subject or text"
        filters={[
          {
            key: "status",
            label: "Statuses",
            options: [
              { value: CONTACT_MESSAGE_OPEN_FILTER, label: "Open (new + read)" },
              ...CONTACT_MESSAGE_STATUSES.map((status) => ({ value: status, label: status })),
            ],
          },
        ]}
      />
      {error && <AdminError message={error} />}
      {data && (
        <RecordList key={query + ids.join()} list={{ path: PATHNAME, query, ids }}>
          <DataTable
            columns={columns}
            rows={data.rows}
            rowKey={(message) => message.id}
            pathname={PATHNAME}
            searchParams={searchParams}
            sort={params.sort}
            emptyMessage="No messages match."
          />
          <Pagination
            page={params.page}
            pageSize={params.pageSize}
            total={data.total}
            pathname={PATHNAME}
            searchParams={searchParams}
          />
        </RecordList>
      )}
    </AdminPage>
  );
}
