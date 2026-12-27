import { requireAdmin } from "@/lib/auth/admin";
import { parseListParams, type SearchParams } from "@/lib/admin/list";
import { listSharedDesigns, type SharedDesignSummary } from "@/lib/sharedDesigns/designs";
import { sharedDesignPath, sharedPicturePath, tokenFromLink, type SharedDesignSource } from "@/lib/sharedDesigns/path";
import { getSharingSwitch } from "@/lib/sharedDesigns/settings";
import { GiftCardSwitchPanel } from "@/components/admin/giftCards/GiftCardSwitchPanel";
import { formatDate } from "@/components/admin/orders/format";
import { RemoveSharedDesign } from "@/components/admin/sharedDesigns/RemoveSharedDesign";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { ListToolbar } from "@/components/admin/ui/ListToolbar";
import { Pagination } from "@/components/admin/ui/Pagination";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";

export const dynamic = "force-dynamic";

const PATHNAME = "/admin/shared-designs";
const NO_MATCH = "none";

const SOURCES: Record<SharedDesignSource, string> = {
  product: "Product page",
  order: "Order confirmation",
  account: "Account",
  email: "Review email",
};

const count = (key: "shares" | "visits" | "make_yours" | "orders", header: string): Column<SharedDesignSummary> => ({
  key,
  header,
  align: "right",
  className: "font-mono",
  cell: (row) => row[key],
});

const columns: Column<SharedDesignSummary>[] = [
  {
    key: "picture",
    header: "Artwork",
    cell: (row) =>
      row.removed_at ? (
        <span className="text-muted">Deleted</span>
      ) : (
        <a href={sharedDesignPath(row.token)} target="_blank" rel="noreferrer" aria-label="Open shared page">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={sharedPicturePath(row.token)} alt="" width={64} height={80} loading="lazy" className="h-20 w-16 object-cover" />
        </a>
      ),
  },
  {
    key: "product",
    header: "Made on",
    cell: (row) => (
      <span className="flex flex-col">
        {row.product_name ?? "Deleted product"}
        <span className="font-mono text-xs text-muted">{sharedDesignPath(row.token)}</span>
      </span>
    ),
  },
  { key: "source", header: "Shared from", cell: (row) => SOURCES[row.source as SharedDesignSource] },
  count("shares", "Shares"),
  count("visits", "Visits"),
  count("make_yours", "Make yours"),
  count("orders", "Orders"),
  { key: "created_at", header: "Made", className: "whitespace-nowrap text-muted", cell: (row) => formatDate(row.created_at) },
  {
    key: "actions",
    header: "",
    cell: (row) =>
      row.removed_at ? (
        <StatusBadge>{row.removed_by === "staff" ? "Removed by staff" : "Removed by customer"}</StatusBadge>
      ) : (
        <RemoveSharedDesign id={row.id} />
      ),
  },
];

export default async function AdminSharedDesignsPage({
  searchParams: pendingSearchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const searchParams = await pendingSearchParams;
  await requireAdmin();
  const params = parseListParams(searchParams, {
    sortable: [],
    defaultSort: { column: "created_at", ascending: false },
  });
  const token = params.q ? tokenFromLink(params.q) ?? NO_MATCH : null;
  const result = await Promise.all([listSharedDesigns(token, params.pageSize, params.from), getSharingSwitch()]).then(
    ([list, setting]) => ({ ...list, setting }),
    (failure: Error) => ({ error: failure.message })
  );

  return (
    <AdminPage title="Shared artwork" description="Artwork customers shared by link, and what came from it.">
      {"error" in result ? (
        <AdminError message={result.error} />
      ) : (
        <>
          <div className="mb-6">
            <GiftCardSwitchPanel name="sharing" setting={result.setting} />
          </div>
          <dl className="mb-6 grid grid-cols-2 gap-px border border-border bg-border sm:grid-cols-5">
            {(
              [
                ["Live links", result.totals.links],
                ["Shares", result.totals.shares],
                ["Visits", result.totals.visits],
                ["Make yours clicks", result.totals.make_yours],
                ["Paid orders", result.totals.orders],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="bg-obsidian p-4">
                <dt className="font-body text-xs text-muted">{label}</dt>
                <dd className="mt-1 font-mono text-xl text-white">{value}</dd>
              </div>
            ))}
          </dl>
          {result.sources.length > 0 && (
            <div className="mb-6 overflow-x-auto border border-border bg-obsidian">
              <table className="w-full font-body text-sm">
                <thead className="text-xs text-muted">
                  <tr className="border-b border-border">
                    {["Shared from", "Links made", "Shares", "Visits", "Make yours", "Paid orders"].map((header, index) => (
                      <th key={header} scope="col" className={`px-4 py-3 font-normal ${index ? "text-right" : "text-left"}`}>
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="text-white">
                  {result.sources.map((row) => (
                    <tr key={row.source} className="border-b border-border last:border-0">
                      <th scope="row" className="px-4 py-3 text-left font-normal">
                        {SOURCES[row.source as SharedDesignSource]}
                      </th>
                      {[row.links, row.shares, row.visits, row.make_yours, row.orders].map((value, index) => (
                        <td key={index} className="px-4 py-3 text-right font-mono">
                          {value}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mb-6 max-w-3xl font-body text-sm text-muted">
            Visits by bots, link previews, staff and the person who shared aren&apos;t counted. An order counts when
            the buyer opened a shared page and checked out in the same visit, unless they rejected cookies. Real numbers are a little higher.
          </p>
          <ListToolbar searchPlaceholder="Paste a shared link" />
          <DataTable
            columns={columns}
            rows={result.rows}
            rowKey={(row) => row.id}
            pathname={PATHNAME}
            searchParams={searchParams}
            sort={params.sort}
            emptyMessage={params.q ? "No shared artwork has this link." : "Nobody has shared artwork yet."}
          />
          <Pagination
            page={params.page}
            pageSize={params.pageSize}
            total={result.total}
            pathname={PATHNAME}
            searchParams={searchParams}
          />
        </>
      )}
    </AdminPage>
  );
}
