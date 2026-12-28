import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { RejectFeeButton } from "@/components/admin/customersCorner/ListingControls";
import { ListingForm } from "@/components/admin/customersCorner/ListingForm";
import { formatCents, formatDate } from "@/components/admin/orders/format";
import { AdminPage } from "@/components/admin/ui/AdminPage";
import { Panel, Row, Section } from "@/components/admin/ui/Detail";
import { isUuid } from "@/lib/admin/list";
import { requireAdmin } from "@/lib/auth/admin";
import { feeCar } from "@/lib/customersCorner/feeEmails";
import { feeOrder, getFee } from "@/lib/customersCorner/listingFees";
import { CORNER_ADMIN_PATH, type ListingType } from "@/lib/customersCorner/path";
import { orderItemImage } from "@/lib/orders/itemImage";
import { orderRef } from "@/lib/orders/orderRef";

export const dynamic = "force-dynamic";

export default async function ReviewCornerFeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireAdmin();
  const fee = isUuid(id) ? await getFee(id) : null;
  if (fee?.status !== "review") notFound();
  const order = await feeOrder(fee);
  const item = order.items?.find((entry) => entry.id === fee.order_item_id);
  const image = item ? orderItemImage(item, []) : null;

  return (
    <AdminPage
      title={feeCar(fee)}
      description={
        <Link href={CORNER_ADMIN_PATH} className="inline-flex items-center gap-1 hover:text-white">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Listed designs
        </Link>
      }
      actions={<RejectFeeButton id={fee.id} />}
    >
      <p className="mb-6 border border-ignition/50 bg-ignition/10 px-4 py-3 font-body text-sm text-white">{fee.reason}</p>
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr] lg:items-start">
        <Section title="Shown on the page" description="Correct anything that needs it. The design goes live when you list it.">
          <ListingForm
            target={{ feeId: fee.id }}
            values={{
              brand: fee.brand ?? "",
              model: fee.model ?? "",
              year: fee.year,
              first_name: fee.first_name ?? "",
              instagram: fee.instagram,
              product_types: fee.product_types as ListingType[],
            }}
          />
        </Section>
        <Panel title="Payment">
          {image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt="The ordered item" className="mb-4 aspect-square w-full bg-carbon object-contain" />
          )}
          <Row label="Fee">
            {formatCents(fee.amount)}, {fee.paid_with === "order" ? "with the order" : "from the account"}
          </Row>
          {fee.amount_refunded > 0 && <Row label="Refunded">{formatCents(fee.amount_refunded)}</Row>}
          {fee.paid_at && <Row label="Paid">{formatDate(fee.paid_at)}</Row>}
          <Row label="Order">
            <Link href={`/admin/orders/${order.id}`} className="underline underline-offset-4">
              {orderRef(order)}
            </Link>
          </Row>
        </Panel>
      </div>
    </AdminPage>
  );
}
