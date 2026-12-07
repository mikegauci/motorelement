import { requireAdmin } from "@/lib/auth/admin";
import { parseListParams, type SearchParams } from "@/lib/admin/list";
import { CUSTOMER_SORTABLE, listCustomers } from "@/lib/supabase/queries/customers";
import type { Customer } from "@/types/customer";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { ListToolbar } from "@/components/admin/ui/ListToolbar";
import { Pagination } from "@/components/admin/ui/Pagination";
import { CustomerEditButton } from "@/components/admin/customers/CustomerEditButton";

const PATHNAME = "/admin/customers";

const columns: Column<Customer>[] = [
  {
    key: "name",
    header: "Name",
    sortKey: "name",
    cell: (customer) => customer.name || <span className="text-muted">—</span>,
  },
  {
    key: "email",
    header: "Email",
    sortKey: "email",
    cell: (customer) => <span className="font-mono text-muted">{customer.email}</span>,
  },
  {
    key: "created_at",
    header: "Joined",
    sortKey: "created_at",
    className: "whitespace-nowrap text-muted",
    cell: (customer) => new Date(customer.createdAt).toLocaleDateString(),
  },
  {
    key: "actions",
    header: "",
    align: "right",
    cell: (customer) => <CustomerEditButton customer={customer} />,
  },
];

export default async function AdminCustomersPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await requireAdmin();
  const params = parseListParams(searchParams, {
    sortable: CUSTOMER_SORTABLE,
    defaultSort: { column: "created_at", ascending: false },
  });
  const { data, error } = await listCustomers(params);

  return (
    <AdminPage
      title="Customers"
      description={data ? `${data.total} matching customers` : undefined}
    >
      <ListToolbar searchPlaceholder="Name or email" />
      {error && <AdminError message={error} />}
      {data && (
        <>
          <DataTable
            columns={columns}
            rows={data.rows}
            rowKey={(customer) => customer.id}
            pathname={PATHNAME}
            searchParams={searchParams}
            sort={params.sort}
            emptyMessage="No customers match."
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
