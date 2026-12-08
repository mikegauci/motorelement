import { requireAdmin } from "@/lib/auth/admin";
import { AdminPage } from "@/components/admin/ui/AdminPage";
import { ProductCreateForm } from "@/components/admin/products/ProductCreateForm";

export const metadata = { title: "Add product — Motor Element Admin" };

export default async function AdminNewProductPage() {
  await requireAdmin();

  return (
    <AdminPage
      title="Add product"
      description="Create the product in Printify first, then paste its product ID. Variants are pulled in disabled; set prices and enable them before activating."
    >
      <ProductCreateForm />
    </AdminPage>
  );
}
