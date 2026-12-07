import { requireAdmin } from "@/lib/auth/admin";
import { getAllProducts } from "@/lib/supabase/queries/products";
import type { Product } from "@/types/product";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { ProductActiveToggle } from "@/components/admin/products/ProductActiveToggle";

function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

const columns: Column<Product>[] = [
  { key: "name", header: "Name", cell: (product) => product.name },
  {
    key: "type",
    header: "Type",
    cell: (product) => (
      <span className="font-sub text-xs font-bold uppercase tracking-widest text-muted">
        {product.type}
      </span>
    ),
  },
  {
    key: "price",
    header: "Base price",
    align: "right",
    cell: (product) => <span className="font-mono">{formatPrice(product.basePrice)}</span>,
  },
  {
    key: "blueprint",
    header: "Blueprint",
    cell: (product) => (
      <span className="font-mono text-muted">{product.printifyBlueprintId}</span>
    ),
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
    key: "actions",
    header: "",
    align: "right",
    cell: (product) => <ProductActiveToggle product={product} />,
  },
];

export default async function AdminProductsPage() {
  await requireAdmin();
  const { data: products, error } = await getAllProducts();

  return (
    <AdminPage title="Products">
      {error && <AdminError message={error} />}
      {products && (
        <DataTable
          columns={columns}
          rows={products}
          rowKey={(product) => product.id}
          pathname="/admin/products"
          searchParams={{}}
          emptyMessage="No products yet."
        />
      )}
    </AdminPage>
  );
}
