import { AdminError, AdminPage } from "@/components/admin/ui/AdminPage";
import { Section } from "@/components/admin/ui/Detail";
import { labelClass } from "@/components/admin/ui/classes";
import { requireAdmin } from "@/lib/auth/admin";
import { formatUsd } from "@/lib/admin/usd";
import { GENERATION_KIND_LABELS } from "@/lib/generation/labels";
import { readCosts, summarizeCosts, type MonthCosts } from "@/lib/supabase/queries/aiCosts";
import { requireServiceClient } from "@/lib/supabase/storage";

export const dynamic = "force-dynamic";
export const metadata = { title: "AI costs" };

const COLUMNS: [keyof MonthCosts, string][] = [
  ["blog", "Blog"],
  ["studio", "Studio"],
  ["customers", "Customer designs"],
  ["openai", "OpenAI"],
  ["fal", "fal.ai"],
  ["total", "Total"],
];
const none: MonthCosts = { blog: 0, studio: 0, customers: 0, fal: 0, openai: 0, total: 0 };
const cell = "whitespace-nowrap px-3 py-2.5 text-right font-mono first:pl-0 first:text-left last:pr-0";

const monthName = (month: string) =>
  new Date(month + "-01T00:00:00Z").toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

function Table({ head, rows }: { head: string[]; rows: { key: string; cells: string[] }[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full font-body text-sm text-white">
        <thead>
          <tr className="border-b border-border">
            {head.map((h) => (
              <th key={h} scope="col" className={`${cell} ${labelClass}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/50">
          {rows.map(({ key, cells }) => (
            <tr key={key}>
              {cells.map((value, i) => (
                <td key={head[i]} className={i ? cell : "min-w-40 py-2.5 pr-3"}>{value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function CostsPage() {
  await requireAdmin();
  const [rows, posts] = await Promise.all([
    readCosts().catch(() => null),
    requireServiceClient().from("blog_posts").select("slug, cost_ref, title:content->>title"),
  ]);
  if (!rows)
    return <AdminPage title="AI costs"><AdminError message="Unable to load AI costs." /></AdminPage>;

  const summary = summarizeCosts(rows);
  const thisMonth = new Date().toISOString().slice(0, 7);
  const current = summary.months.find(([month]) => month === thisMonth)?.[1] ?? none;
  const titles = new Map((posts.data ?? []).map((p) => [p.cost_ref as string, p.title as string]));
  const blog = Object.entries(summary.posts).sort((a, b) => b[1].total - a[1].total);

  return (
    <AdminPage
      title="AI costs"
      description="Estimates in US dollars, from the usage OpenAI reports and fal.ai's listed prices. Your invoices may differ. OpenAI costs are recorded from 29 December 2026."
    >
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {COLUMNS.map(([key, label]) => (
            <div key={key} className="border border-border bg-obsidian p-4 sm:p-5">
              <p className={labelClass}>{label}</p>
              <p className="me-stat mt-2 font-heading text-white">{formatUsd(current[key])}</p>
              <p className="mt-1 font-body text-xs text-muted">This month</p>
            </div>
          ))}
        </div>
        <Section title="By month" description="Blog, Studio and Customer designs add up to the total. So do OpenAI and fal.ai.">
          <Table
            head={["Month", ...COLUMNS.map(([, label]) => label)]}
            rows={summary.months.map(([month, costs]) => ({
              key: month,
              cells: [monthName(month), ...COLUMNS.map(([key]) => formatUsd(costs[key]))],
            }))}
          />
        </Section>
        <Section title="By type" description="All time.">
          <Table
            head={["Type", "Requests", "Cost"]}
            rows={summary.byKind.kinds.map(({ kind, jobs, spend }) => ({
              key: kind,
              cells: [GENERATION_KIND_LABELS[kind], String(jobs), formatUsd(spend)],
            }))}
          />
        </Section>
        <Section title="By blog post" description="All time, including images you didn't keep.">
          {blog.length ? (
            <Table
              head={["Post", "Requests", "Cost"]}
              rows={blog.map(([ref, costs]) => ({
                key: ref,
                cells: [
                  titles.get(ref) ?? "Deleted or unsaved post",
                  String(costs.kinds.reduce((sum, k) => sum + k.jobs, 0)),
                  formatUsd(costs.total),
                ],
              }))}
            />
          ) : (
            <p className="font-body text-sm text-muted">No blog costs yet.</p>
          )}
        </Section>
      </div>
    </AdminPage>
  );
}
