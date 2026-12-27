import Link from "next/link";
import { redirect } from "next/navigation";
import { ListingForm } from "@/components/admin/customersCorner/ListingForm";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { buttonClass } from "@/components/admin/ui/classes";
import { Section } from "@/components/admin/ui/Detail";
import { isUuid, type SearchParams } from "@/lib/admin/list";
import { requireAdmin } from "@/lib/auth/admin";
import { ListingError, listingDraft, listingIdsForItems } from "@/lib/customersCorner/listings";
import { CORNER_ADMIN_PATH } from "@/lib/customersCorner/path";
import { orderRef } from "@/lib/orders/orderRef";

export const dynamic = "force-dynamic";

const TITLE = "List a design";

export default async function NewCornerListingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { item: itemId } = await searchParams;
  await requireAdmin();
  if (typeof itemId !== "string" || !isUuid(itemId)) {
    return (
      <AdminPage title={TITLE}>
        <Section title="Start from a paid order">
          <p className="mb-5 max-w-xl font-body text-sm text-muted">
            Open the order with the design, then choose “List in Customer&apos;s Corner” under the item.
          </p>
          <Link href="/admin/orders" className={buttonClass.primary}>
            Open orders
          </Link>
        </Section>
      </AdminPage>
    );
  }
  const existing = (await listingIdsForItems([itemId])).get(itemId);
  if (existing) redirect(`${CORNER_ADMIN_PATH}/${existing}`);
  const draft = await listingDraft(itemId).catch((error) => {
    if (error instanceof ListingError) return error;
    throw error;
  });
  if (draft instanceof ListingError) {
    return (
      <AdminPage title={TITLE}>
        <AdminError message={draft.message} />
      </AdminPage>
    );
  }

  return (
    <AdminPage title={TITLE} description={`${draft.product.name} from order ${orderRef(draft.order)}`}>
      <Section title="Shown on the page" description="The design goes live as soon as you list it. It stays staff only while the shop is off.">
        <ListingForm
          target={{ itemId }}
          values={{ ...draft.suggested, model: "", year: null, instagram: null, product_types: ["apparel", "poster", "canvas"] }}
        />
      </Section>
    </AdminPage>
  );
}
