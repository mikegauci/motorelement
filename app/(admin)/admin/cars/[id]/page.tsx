import { notFound } from "next/navigation";
import { CarEditor } from "@/components/admin/cars/CarEditor";
import { isUuid } from "@/lib/admin/list";
import { requireAdmin } from "@/lib/auth/admin";
import { getAdminCar } from "@/lib/cars/queries";

export const dynamic = "force-dynamic";

export default async function EditCarPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const car = isUuid(id) ? await getAdminCar(id) : null;
  if (!car) notFound();
  return <CarEditor key={car.id} initial={car} />;
}
