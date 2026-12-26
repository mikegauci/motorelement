import { CarEditor } from "@/components/admin/cars/CarEditor";
import { requireAdmin } from "@/lib/auth/admin";

export const dynamic = "force-dynamic";

export default async function NewCarPage() {
  await requireAdmin();
  return <CarEditor />;
}
