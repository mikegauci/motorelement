import Link from "next/link";
import type { ListSort, SearchParams } from "@/lib/admin/list";
import { EMAIL_TYPE_LABELS, type EmailLogRow, type EmailStatus } from "@/lib/supabase/queries/emails";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { StatusBadge, type BadgeTone } from "@/components/admin/ui/StatusBadge";
import { formatDateTime, humanize } from "@/components/admin/orders/format";

const EMAIL_STATUS_TONES: Record<EmailStatus, BadgeTone> = {
  scheduled: "info",
  sending: "progress",
  sent: "success",
  skipped: "neutral",
  failed: "danger",
  cancelled: "neutral",
};

const SINGLE_EMAIL_TYPES = ["review_request", "win_back", "referral_invite"];

function typeLabel(row: EmailLogRow) {
  const label = EMAIL_TYPE_LABELS[row.type] ?? humanize(row.type);
  return row.step && !SINGLE_EMAIL_TYPES.includes(row.type) ? `${label} · ${row.step}` : label;
}

function when(row: EmailLogRow) {
  if (row.sentAt) return { label: "Sent", value: row.sentAt };
  if (row.status === "scheduled" && row.sendAfter) return { label: "Due", value: row.sendAfter };
  return { label: "Queued", value: row.createdAt };
}

function columns(showEmail: boolean): Column<EmailLogRow>[] {
  return [
    {
      key: "type",
      header: "Email",
      cell: (row) => (
        <span className="flex flex-col">
          <span className="text-white">{typeLabel(row)}</span>
          {row.orderId && (
            <Link href={`/admin/orders/${row.orderId}`} className="text-xs text-muted hover:text-ignition">
              View order
            </Link>
          )}
        </span>
      ),
    },
    ...(showEmail
      ? [
          {
            key: "email",
            header: "Recipient",
            cell: (row: EmailLogRow) => <span className="break-all font-mono text-xs text-white">{row.email}</span>,
          },
        ]
      : []),
    {
      key: "status",
      header: "Status",
      cell: (row) => {
        const note = row.error ?? row.skipReason;
        return (
          <span className="flex flex-col items-start gap-1">
            <StatusBadge tone={EMAIL_STATUS_TONES[row.status] ?? "neutral"}>{row.status}</StatusBadge>
            {note && (
              <span title={note} className="line-clamp-1 max-w-[16rem] text-xs text-muted">
                {humanize(note)}
              </span>
            )}
          </span>
        );
      },
    },
    {
      key: "code",
      header: "Code",
      cell: (row) => <span className="font-mono text-xs">{row.promotionCode ?? "—"}</span>,
    },
    {
      key: "created_at",
      header: "When",
      sortKey: "created_at",
      className: "whitespace-nowrap",
      cell: (row) => {
        const { label, value } = when(row);
        return (
          <span className="flex flex-col">
            <span className="text-white">{formatDateTime(value)}</span>
            <span className="text-xs text-muted">
              {label}
              {row.resendId && (
                <>
                  {" · "}
                  <a
                    href={`https://resend.com/emails/${row.resendId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-ignition"
                  >
                    Resend
                  </a>
                </>
              )}
            </span>
          </span>
        );
      },
    },
  ];
}

export function EmailLogTable({
  rows,
  pathname,
  searchParams,
  sort,
  showEmail = true,
  emptyMessage = "No emails match.",
}: {
  rows: EmailLogRow[];
  pathname: string;
  searchParams: SearchParams;
  sort?: ListSort;
  showEmail?: boolean;
  emptyMessage?: string;
}) {
  return (
    <DataTable
      columns={columns(showEmail)}
      rows={rows}
      rowKey={(row) => `${row.type}-${row.id}`}
      pathname={pathname}
      searchParams={searchParams}
      sort={sort}
      emptyMessage={emptyMessage}
    />
  );
}
