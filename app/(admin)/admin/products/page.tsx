import Link from "next/link";
import { Pencil, Plus } from "lucide-react";
import { requireAdmin } from "@/lib/auth/admin";
import { parseListParams, type SearchParams } from "@/lib/admin/list";
import { listProducts, PRODUCT_SORTABLE } from "@/lib/supabase/queries/products";
import { PRODUCT_TYPES, PRODUCT_VISIBILITIES, type Product } from "@/types/product";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { ListToolbar } from "@/components/admin/ui/ListToolbar";
import { Pagination } from "@/components/admin/ui/Pagination";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass } from "@/components/admin/ui/classes";
import { ProductActiveToggle } from "@/components/admin/products/ProductActiveToggle";
import { formatCents } from "@/components/admin/products/format";
import { getAdminDropProductIds } from "@/lib/supabase/queries/drops";

const PATHNAME = "/admin/products";

const buildColumns = (dropIds: Set<string>): Column<Product>[] => [
  {
    key: "name",
    header: "Name",
    sortKey: "name",
    cell: (product) => (
      <Link href={`${PATHNAME}/${product.id}`} className="text-white hover:text-ignition">
        <span className="flex items-center gap-2">
          {product.name}
          {dropIds.has(product.id) && <StatusBadge tone="warning">Limited</StatusBadge>}
        </span>
        <span className="block font-mono text-xs text-muted">/{product.slug}</span>
      </Link>
    ),
  },
  {
    key: "type",
    header: "Type",
    sortKey: "type",
    cell: (product) => (
      <span className="font-sub text-xs font-bold uppercase tracking-widest text-muted">
        {product.type}
      </span>
    ),
  },
  {
    key: "base_price",
    header: "From",
    sortKey: "base_price",
    align: "right",
    cell: (product) => <span className="font-mono">{formatCents(product.basePrice)}</span>,
  },
  {
    key: "visibility",
    header: "Visibility",
    cell: (product) => (
      <StatusBadge tone={product.visibility === "public" ? "info" : "neutral"}>
        {product.visibility}
      </StatusBadge>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (product) => (
      <StatusBadge tone={product.active ? "success" : "neutral"}>
        {product.active ? "Active" : "Inactive"}
      </StatusBadge>
    ),
  },
  {
    key: "synced",
    header: "Synced",
    className: "whitespace-nowrap text-muted",
    cell: (product) =>
      product.printifySyncedAt
        ? new Date(product.printifySyncedAt).toLocaleDateString()
        : "Never",
  },
  {
    key: "actions",
    header: "",
    align: "right",
    cell: (product) => (
      <div className="flex justify-end gap-2">
        <Link href={`${PATHNAME}/${product.id}`} className={buttonClass.ghost}>
          <Pencil className="h-3.5 w-3.5" aria-hidden />
          Edit
        </Link>
        <ProductActiveToggle product={product} />
      </div>
    ),
  },
];

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await requireAdmin();
  const params = parseListParams(searchParams, {
    sortable: PRODUCT_SORTABLE,
    defaultSort: { column: "sort_order", ascending: true },
    filters: {
      type: PRODUCT_TYPES,
      visibility: PRODUCT_VISIBILITIES,
      status: ["active", "inactive"],
    },
  });
  const { data, error } = await listProducts(params);
  const { data: dropIds } = await getAdminDropProductIds(
    (data?.rows ?? []).map((product) => product.id)
  );

  return (
    <AdminPage
      title="Products"
      description={data ? `${data.total} matching products` : undefined}
      actions={
        <Link href={`${PATHNAME}/new`} className={buttonClass.primary}>
          <Plus className="h-4 w-4" aria-hidden />
          Add product
        </Link>
      }
    >
      <ListToolbar
        searchPlaceholder="Name or slug"
        filters={[
          {
            key: "type",
            label: "Types",
            options: PRODUCT_TYPES.map((type) => ({ value: type, label: type })),
          },
          {
            key: "visibility",
            label: "Visibility",
            options: PRODUCT_VISIBILITIES.map((v) => ({ value: v, label: v })),
          },
          {
            key: "status",
            label: "Statuses",
            options: [
              { value: "active", label: "Active" },
              { value: "inactive", label: "Inactive" },
            ],
          },
        ]}
      />
      {error && <AdminError message={error} />}
      {data && (
        <>
          <DataTable
            columns={buildColumns(dropIds ?? new Set())}
            rows={data.rows}
            rowKey={(product) => product.id}
            pathname={PATHNAME}
            searchParams={searchParams}
            sort={params.sort}
            emptyMessage="No products match."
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
