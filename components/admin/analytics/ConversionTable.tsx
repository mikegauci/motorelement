import type { ConversionRow } from "@/lib/analytics/visitors";
import { formatCents } from "@/components/admin/orders/format";
import { labelClass } from "@/components/admin/ui/classes";

const HEADERS = ["Visitors", "Designs", "Carts", "Orders", "Revenue"];

export function ConversionTable({
  heading,
  rows,
  empty = "No visits in this range.",
}: {
  heading: string;
  rows: ConversionRow[];
  empty?: string;
}) {
  if (rows.length === 0) return <p className="font-body text-sm text-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[440px] text-left">
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className={`pb-3 pr-4 ${labelClass}`}>
              {heading}
            </th>
            {HEADERS.map((header) => (
              <th key={header} scope="col" className={`pb-3 pl-4 text-right ${labelClass}`}>
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="font-body text-sm text-white">
          {rows.map((row) => (
            <tr key={row.label} className="border-b border-border/50">
              <td className="max-w-[220px] break-words py-3 pr-4">{row.label}</td>
              {[row.visitors, row.designs, row.carts, row.orders].map((value, index) => (
                <td key={HEADERS[index]} className="py-3 pl-4 text-right font-mono">
                  {value.toLocaleString()}
                </td>
              ))}
              <td className="py-3 pl-4 text-right font-mono">{formatCents(row.revenue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
