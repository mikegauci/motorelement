import Link from "next/link";
import { CarList } from "@/components/admin/cars/CarList";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { buttonClass } from "@/components/admin/ui/classes";
import { requireAdmin } from "@/lib/auth/admin";
import { listAdminCars } from "@/lib/cars/queries";

export const dynamic = "force-dynamic";

export default async function CarsAdminPage() {
  await requireAdmin();
  const { data: cars, error } = await listAdminCars();
  return (
    <AdminPage
      title="Cars"
      description="One page for each car model. The order here is the order on the cars page."
      actions={
        <Link href="/admin/cars/new" className={buttonClass.primary}>
          Add car
        </Link>
      }
    >
      {error ? (
        <AdminError message={`Could not load cars: ${error}`} />
      ) : cars.length > 0 ? (
        <CarList cars={cars} />
      ) : (
        <p className="border border-dashed border-border px-6 py-12 text-center font-body text-sm text-muted">
          No cars yet. Add the first one.
        </p>
      )}
    </AdminPage>
  );
}
