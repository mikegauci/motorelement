import { AnalyticsNotice } from "@/components/admin/analytics/AnalyticsNotice";
import { formatCents } from "@/components/admin/orders/format";
import { labelClass } from "@/components/admin/ui/classes";
import { getCarResults } from "@/lib/analytics/visitors";
import type { CarPage } from "@/lib/cars/model";

const HEADERS = ["Visitors", "Clicked a product", "Added to cart", "Started checkout", "Paid orders", "Sales"];

export async function CarResults({
  cars,
  range,
}: {
  cars: Pick<CarPage, "slug" | "name" | "published_at">[];
  range: { from: string | null; to: string | null };
}) {
  const result = await getCarResults(range);
  if (result.status !== "ok") return <AnalyticsNotice result={result} />;
  const { since, rows } = result.data;
  const bySlug = new Map(rows.map((row) => [row.car, row]));
  const shown = cars.filter(({ slug, published_at }) => published_at || bySlug.has(slug));

  return (
    <>
      <p className="font-body text-sm text-white">
        {since
          ? `Counting began on ${new Date(`${since}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}.`
          : "Nothing counted yet. Counting begins with the first visit to a published car page."}
      </p>
      {shown.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className={`pb-3 pr-4 ${labelClass}`}>
                  Car
                </th>
                {HEADERS.map((header) => (
                  <th key={header} scope="col" className={`pb-3 pl-4 text-right ${labelClass}`}>
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="font-body text-sm text-white">
              {shown.map(({ slug, name }) => {
                const row = bySlug.get(slug);
                const counts = [row?.visitors, row?.clicks, row?.carts, row?.checkouts, row?.orders];
                return (
                  <tr key={slug} className="border-b border-border/50">
                    <th scope="row" className="py-3 pr-4 font-normal">
                      {name}
                    </th>
                    {counts.map((count, index) => (
                      <td key={HEADERS[index]} className="py-3 pl-4 text-right font-mono">
                        {(count ?? 0).toLocaleString()}
                      </td>
                    ))}
                    <td className="py-3 pl-4 text-right font-mono">{formatCents(row?.revenue ?? 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="max-w-3xl font-body text-xs leading-relaxed text-muted">
        An order counts for the last car page the shopper opened before checkout, in the same visit. Someone who comes
        back another day isn&apos;t counted, and neither is anyone who chose Reject for cookies or uses a staff browser.
        If they made no cookie choice, reloading the page starts a new visit. Sales include shipping and aren&apos;t
        reduced by later refunds.
      </p>
    </>
  );
}
