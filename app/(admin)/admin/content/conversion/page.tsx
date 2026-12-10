import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { StatusBadge, type BadgeTone } from "@/components/admin/ui/StatusBadge";
import { ConversionEditor } from "@/components/admin/content/ConversionEditor";
import { getAdminContent } from "@/lib/supabase/queries/content";
import { getFirstOrderSignupStats, type FirstOrderSignup } from "@/lib/supabase/queries/conversion";
import { getRecentOrderToasts } from "@/lib/conversion/recentOrders";
import { FIRST_ORDER_CODE_DAYS, FIRST_ORDER_PERCENT_OFF } from "@/lib/conversion/offer";

export const metadata = { title: "Conversion — Admin" };

const PATHNAME = "/admin/content/conversion";

const STATUS_TONES: Record<string, BadgeTone> = {
  sent: "success",
  failed: "danger",
  ineligible: "neutral",
  pending: "progress",
};

const STATUS_LABELS: Record<string, string> = {
  sent: "Code sent",
  failed: "Failed",
  ineligible: "Existing customer",
  pending: "Sending",
};

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

const COLUMNS: Column<FirstOrderSignup>[] = [
  { key: "email", header: "Email", cell: (row) => <span className="text-white">{row.email}</span> },
  {
    key: "status",
    header: "Status",
    cell: (row) => (
      <span title={row.error ?? undefined}>
        <StatusBadge tone={STATUS_TONES[row.status] ?? "neutral"}>{STATUS_LABELS[row.status] ?? row.status}</StatusBadge>
      </span>
    ),
  },
  { key: "code", header: "Code", cell: (row) => <span className="font-mono text-xs">{row.promotionCode ?? "—"}</span> },
  {
    key: "expires",
    header: "Expires",
    cell: (row) => (row.expiresAt ? DATE_FORMAT.format(new Date(row.expiresAt)) : "—"),
  },
  { key: "created", header: "Signed up", cell: (row) => DATE_FORMAT.format(new Date(row.createdAt)) },
];

export default async function ConversionPage() {
  const [{ data, error }, stats, toasts] = await Promise.all([
    getAdminContent("conversion"),
    getFirstOrderSignupStats(),
    getRecentOrderToasts(),
  ]);

  return (
    <AdminPage title="Conversion" description="The first-order popup and recently ordered toasts.">
      {error || !data ? (
        <AdminError message={error ?? "Could not load the settings."} />
      ) : (
        <ConversionEditor
          initial={data.data}
          toasts={toasts}
          percentOff={FIRST_ORDER_PERCENT_OFF}
          days={FIRST_ORDER_CODE_DAYS}
        />
      )}

      <section className="mt-10 flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-heading text-2xl uppercase text-white">Popup signups</h2>
          {stats.data && (
            <p className="font-body text-sm text-muted">
              {stats.data.counts.sent} sent · {stats.data.counts.failed} failed · {stats.data.counts.ineligible}{" "}
              existing customers
            </p>
          )}
        </div>
        {stats.error || !stats.data ? (
          <AdminError message={stats.error ?? "Could not load signups."} />
        ) : (
          <DataTable
            columns={COLUMNS}
            rows={stats.data.recent}
            rowKey={(row) => row.id}
            pathname={PATHNAME}
            searchParams={{}}
            emptyMessage="No signups yet."
          />
        )}
      </section>
    </AdminPage>
  );
}
