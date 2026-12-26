import { Suspense } from "react";
import Link from "next/link";
import { CarList } from "@/components/admin/cars/CarList";
import { CarResults } from "@/components/admin/cars/CarResults";
import { RangePicker } from "@/components/admin/dashboard/RangePicker";
import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { buttonClass } from "@/components/admin/ui/classes";
import { Section } from "@/components/admin/ui/Detail";
import type { SearchParams } from "@/lib/admin/list";
import { requireAdmin } from "@/lib/auth/admin";
import { listAdminCars } from "@/lib/cars/queries";
import { parseMetricsRange } from "@/lib/supabase/queries/metrics";

export const dynamic = "force-dynamic";

export default async function CarsAdminPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAdmin();
  const range = parseMetricsRange(await searchParams);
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
        <div className="flex flex-col gap-8">
          <CarList cars={cars} />
          <Section title="Results by car" description={range.label}>
            <div className="flex flex-col gap-5">
              <RangePicker
                basePath="/admin/cars"
                active={range.preset}
                from={range.preset === "custom" ? range.from : null}
                to={range.preset === "custom" ? range.to : null}
              />
              <Suspense
                key={`${range.from}-${range.to}`}
                fallback={<p className="font-body text-sm text-muted">Loading results…</p>}
              >
                <CarResults cars={cars} range={range} />
              </Suspense>
            </div>
          </Section>
        </div>
      ) : (
        <p className="border border-dashed border-border px-6 py-12 text-center font-body text-sm text-muted">
          No cars yet. Add the first one.
        </p>
      )}
    </AdminPage>
  );
}
