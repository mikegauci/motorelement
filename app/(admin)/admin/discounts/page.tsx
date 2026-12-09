import { requireAdmin } from "@/lib/auth/admin";
import type { SearchParams } from "@/lib/admin/list";
import { listDiscounts, stripeErrorMessage, type Discount } from "@/lib/stripe/discounts";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { DataTable, type Column } from "@/components/admin/ui/DataTable";
import { formatDate } from "@/components/admin/orders/format";
import {
  discountRestrictions,
  discountValue,
} from "@/components/admin/discounts/format";
import { NewDiscountButton } from "@/components/admin/discounts/NewDiscountButton";
import { DiscountActiveToggle } from "@/components/admin/discounts/DiscountActiveToggle";

export const dynamic = "force-dynamic";

const PATHNAME = "/admin/discounts";

const columns: Column<Discount>[] = [
  {
    key: "code",
    header: "Code",
    cell: (discount) => (
      <span className="flex flex-col">
        <span className="font-mono text-white">{discount.code}</span>
        {discount.couponName && discount.couponName !== discount.code && (
          <span className="text-xs text-muted">{discount.couponName}</span>
        )}
      </span>
    ),
  },
  {
    key: "value",
    header: "Discount",
    cell: (discount) => <span className="whitespace-nowrap">{discountValue(discount)}</span>,
  },
  {
    key: "rules",
    header: "Rules",
    cell: (discount) => {
      const rules = discountRestrictions(discount);
      return rules.length ? (
        <span className="flex flex-col text-xs text-muted">
          {rules.map((rule) => (
            <span key={rule}>{rule}</span>
          ))}
        </span>
      ) : (
        <span className="text-xs text-muted">Anyone</span>
      );
    },
  },
  {
    key: "uses",
    header: "Uses",
    align: "right",
    cell: (discount) => (
      <span className="font-mono">
        {discount.timesRedeemed}
        {discount.maxRedemptions != null && (
          <span className="text-muted"> / {discount.maxRedemptions}</span>
        )}
      </span>
    ),
  },
  {
    key: "expires",
    header: "Expires",
    cell: (discount) => (
      <span className="whitespace-nowrap text-muted">
        {discount.expiresAt ? formatDate(discount.expiresAt) : "Never"}
      </span>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (discount) => <DiscountActiveToggle key={discount.id} discount={discount} />,
  },
];

export default async function AdminDiscountsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await requireAdmin();

  let discounts: Discount[] | null = null;
  let error: string | null = null;
  try {
    discounts = await listDiscounts();
  } catch (caught) {
    console.error("[admin discounts] list failed", caught);
    error = stripeErrorMessage(caught) ?? "Could not load discount codes from Stripe.";
  }
  const testMode = !(process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_live_");

  return (
    <AdminPage
      title="Discounts"
      description={
        <>
          Promotion codes in Stripe{testMode && " (test mode)"}. Customers enter them on the Stripe
          checkout page. Codes made in the Stripe dashboard show here too.
        </>
      }
      actions={<NewDiscountButton />}
    >
      {error ? (
        <AdminError message={error} />
      ) : (
        <DataTable
          columns={columns}
          rows={discounts ?? []}
          rowKey={(discount) => discount.id}
          pathname={PATHNAME}
          searchParams={searchParams}
          emptyMessage="No discount codes yet."
        />
      )}
    </AdminPage>
  );
}
