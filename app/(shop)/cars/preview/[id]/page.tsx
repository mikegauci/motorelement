import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CarView } from "@/components/cars/CarView";
import { isUuid } from "@/lib/admin/list";
import { requireAdmin } from "@/lib/auth/admin";
import { staffCarImageUrl } from "@/lib/cars/model";
import { carProducts, otherCars } from "@/lib/cars/page";
import { getAdminCar, publishedCars } from "@/lib/cars/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "Car preview | Motor Element" },
  robots: { index: false, follow: false },
};

export default async function CarPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [car, cars, products] = await Promise.all([getAdminCar(id), publishedCars(), carProducts()]);
  if (!car) notFound();
  return (
    <>
      <div
        role="status"
        className="border-b border-yellow-500/40 bg-yellow-900/20 px-6 py-3 text-center text-sm text-yellow-200"
      >
        Staff preview of the last saved version. {car.published_at ? "This car is published." : "Customers can't see it."}{" "}
        <Link href={`/admin/cars/${car.id}`} className="text-white underline underline-offset-4">
          Back to editing
        </Link>
      </div>
      <CarView car={car} products={products} others={otherCars(cars, car)} imageUrl={staffCarImageUrl} preview />
    </>
  );
}
