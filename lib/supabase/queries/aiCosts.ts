import type { GenerationKind } from "@/lib/generation/labels";
import { allRows } from "@/lib/supabase/pages";
import { requireServiceClient } from "@/lib/supabase/storage";

export type CostRow = {
  kind: GenerationKind;
  provider: "fal" | "openai";
  admin: boolean;
  est_cost_usd: number | string;
  blog_ref: string | null;
  created_at: string;
};
export type CostUse = "blog" | "studio" | "customers";
export type MonthCosts = Record<CostUse | CostRow["provider"] | "total", number>;
export type PostCosts = {
  total: number;
  kinds: { kind: GenerationKind; jobs: number; spend: number }[];
};

const COST_COLUMNS =
  "kind, provider, admin, est_cost_usd, blog_ref, created_at";

function costUse(row: Pick<CostRow, "kind" | "admin" | "blog_ref">): CostUse {
  if (row.blog_ref || row.kind.startsWith("blog_")) return "blog";
  return row.admin ? "studio" : "customers";
}

function sumKinds(rows: CostRow[]): PostCosts {
  const kinds = new Map<GenerationKind, PostCosts["kinds"][number]>();
  let total = 0;
  for (const row of rows) {
    const spend = Number(row.est_cost_usd);
    const entry = kinds.get(row.kind) ?? { kind: row.kind, jobs: 0, spend: 0 };
    entry.jobs += 1;
    entry.spend += spend;
    total += spend;
    kinds.set(row.kind, entry);
  }
  return { total, kinds: [...kinds.values()].sort((a, b) => b.spend - a.spend) };
}

export function summarizeCosts(rows: CostRow[]) {
  const months = new Map<string, MonthCosts>();
  const posts = new Map<string, CostRow[]>();
  for (const row of rows) {
    const month = row.created_at.slice(0, 7);
    const entry = months.get(month) ?? {
      blog: 0, studio: 0, customers: 0, fal: 0, openai: 0, total: 0,
    };
    const spend = Number(row.est_cost_usd);
    entry[costUse(row)] += spend;
    entry[row.provider] += spend;
    entry.total += spend;
    months.set(month, entry);
    if (row.blog_ref)
      posts.set(row.blog_ref, [...(posts.get(row.blog_ref) ?? []), row]);
  }
  return {
    months: [...months].sort(([a], [b]) => b.localeCompare(a)),
    posts: Object.fromEntries(
      [...posts].map(([ref, list]) => [ref, sumKinds(list)]),
    ) as Record<string, PostCosts>,
    byKind: sumKinds(rows),
  };
}

export async function readCosts(blogOnly = false): Promise<CostRow[]> {
  return allRows<CostRow>("AI costs", (from, to) => {
    const query = requireServiceClient()
      .from("generation_jobs")
      .select(COST_COLUMNS)
      .not("status", "in", "(failed,cancelled)")
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to);
    return (blogOnly ? query.not("blog_ref", "is", null) : query).returns<
      CostRow[]
    >();
  });
}

export async function postCosts(ref: string): Promise<PostCosts> {
  const rows = await allRows<CostRow>("Post costs", (from, to) =>
    requireServiceClient()
      .from("generation_jobs")
      .select(COST_COLUMNS)
      .eq("blog_ref", ref)
      .not("status", "in", "(failed,cancelled)")
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to)
      .returns<CostRow[]>(),
  );
  return sumKinds(rows);
}
