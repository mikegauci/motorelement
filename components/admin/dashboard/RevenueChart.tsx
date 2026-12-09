import type { DashboardMetrics } from "@/lib/supabase/queries/metrics";
import { formatCents } from "@/components/admin/orders/format";

const WIDTH = 720;
const HEIGHT = 200;
const PAD_TOP = 12;
const PAD_BOTTOM = 1;

function shortDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function RevenueChart({ series }: { series: DashboardMetrics["series"] }) {
  const { points, bucket } = series;
  if (points.length === 0) {
    return (
      <div className="border border-dashed border-border px-6 py-12 text-center font-body text-sm text-muted">
        No orders in this range.
      </div>
    );
  }

  const max = Math.max(...points.map((point) => point.revenue), 1);
  const plotHeight = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const slot = WIDTH / points.length;
  const barWidth = Math.max(1, Math.min(24, slot * 0.7));
  const labelEvery = Math.ceil(points.length / 6);
  const total = points.reduce((sum, point) => sum + point.revenue, 0);

  return (
    <figure>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Revenue by ${bucket}, ${formatCents(total)} in total`}
        className="h-48 w-full sm:h-56"
        preserveAspectRatio="none"
      >
        <line
          x1={0}
          x2={WIDTH}
          y1={HEIGHT - PAD_BOTTOM}
          y2={HEIGHT - PAD_BOTTOM}
          className="stroke-border"
          strokeWidth={1}
        />
        {points.map((point, index) => {
          const height = (point.revenue / max) * plotHeight;
          const x = index * slot + (slot - barWidth) / 2;
          return (
            <g key={point.date}>
              <rect
                x={x}
                y={HEIGHT - PAD_BOTTOM - height}
                width={barWidth}
                height={Math.max(height, point.revenue > 0 ? 2 : 0)}
                className="fill-ignition"
              >
                <title>
                  {`${bucket === "week" ? "Week of " : ""}${shortDate(point.date)}: ${formatCents(point.revenue)} · ${point.orders} order${point.orders === 1 ? "" : "s"}`}
                </title>
              </rect>
            </g>
          );
        })}
      </svg>
      <div className="relative mt-2 h-4" aria-hidden>
        {points.map((point, index) =>
          index % labelEvery === 0 ? (
            <span
              key={point.date}
              className="absolute -translate-x-1/2 whitespace-nowrap font-mono text-[11px] text-muted"
              style={{ left: `${((index + 0.5) / points.length) * 100}%` }}
            >
              {shortDate(point.date)}
            </span>
          ) : null
        )}
      </div>
      <figcaption className="mt-2 font-body text-xs text-muted">
        Web revenue after discounts, by {bucket} (UTC). Peak {formatCents(max)}. Hover a bar for details.
      </figcaption>
    </figure>
  );
}
