import type { CountRow } from "@/lib/analytics/visitors";
import type { GenerationKind } from "@/lib/generation/labels";
import {
  CAR_BODY_LABELS,
  CAR_ERA_LABELS,
  CAR_ORIGIN_LABELS,
  parseCarTags,
} from "@/lib/shop/recommendations";
import { storefrontName } from "@/lib/shop/productNames";
import { createClient } from "@/lib/supabase/server";

const ROW_LIMIT = 1000;
const TOP = 10;
const NOT_SOLD = "(cancelled,refunded,pending,expired)";

interface AudienceMetrics {
  truncated: boolean;
  designs: number;
  designsBought: number;
  eras: CountRow[];
  origins: CountRow[];
  bodies: CountRow[];
  products: CountRow[];
  sizes: CountRow[];
  colors: CountRow[];
  failures: Array<{ kind: GenerationKind; jobs: number; failed: number }>;
}

class Counter {
  private counts = new Map<string, number>();

  add(label: string | null | undefined, amount = 1) {
    if (label) this.counts.set(label, (this.counts.get(label) ?? 0) + amount);
  }

  rows(): CountRow[] {
    return Array.from(this.counts, ([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, TOP);
  }
}

function requestId(metadata: unknown) {
  if (!metadata || typeof metadata !== "object") return null;
  const id = (metadata as Record<string, unknown>).fal_request_id;
  return typeof id === "string" ? id : null;
}

export async function getAudienceMetrics(range: {
  from: string | null;
  to: string | null;
}): Promise<{ data: AudienceMetrics | null; error: string | null }> {
  const supabase = await createClient();
  const from = range.from ?? "1970-01-01T00:00:00Z";
  const to = range.to ?? new Date().toISOString();

  const [imagesRes, jobsRes, itemsRes, boughtRes] = await Promise.all([
    supabase
      .from("generated_car_images")
      .select("id, tags, metadata")
      .gte("created_at", from)
      .lte("created_at", to)
      .order("created_at", { ascending: false })
      .limit(ROW_LIMIT),
    supabase
      .from("generation_jobs")
      .select("fal_request_id, kind, status, admin")
      .gte("created_at", from)
      .lte("created_at", to)
      .order("created_at", { ascending: false })
      .limit(ROW_LIMIT),
    supabase
      .from("order_items")
      .select("size, color, quantity, products(name), orders!inner(paid_at, status, created_at)")
      .not("orders.paid_at", "is", null)
      .not("orders.status", "in", NOT_SOLD)
      .gte("orders.created_at", from)
      .lte("orders.created_at", to)
      .limit(ROW_LIMIT),
    supabase
      .from("order_items")
      .select("generated_car_image_id, orders!inner(paid_at, created_at)")
      .not("generated_car_image_id", "is", null)
      .not("orders.paid_at", "is", null)
      .gte("orders.created_at", from)
      .limit(ROW_LIMIT),
  ]);

  const error = imagesRes.error ?? jobsRes.error ?? itemsRes.error ?? boughtRes.error;
  if (error) return { data: null, error: error.message };

  const jobs = jobsRes.data ?? [];
  const adminRequests = new Set(jobs.filter((job) => job.admin).map((job) => job.fal_request_id));
  const images = (imagesRes.data ?? []).filter((image) => {
    const id = requestId(image.metadata);
    return !id || !adminRequests.has(id);
  });
  const bought = new Set((boughtRes.data ?? []).map((item) => item.generated_car_image_id));

  const eras = new Counter();
  const origins = new Counter();
  const bodies = new Counter();
  for (const image of images) {
    const tags = parseCarTags(image.tags);
    if (!tags) continue;
    eras.add(CAR_ERA_LABELS[tags.era]);
    origins.add(CAR_ORIGIN_LABELS[tags.origin]);
    if (tags.body) bodies.add(CAR_BODY_LABELS[tags.body]);
  }

  const products = new Counter();
  const sizes = new Counter();
  const colors = new Counter();
  for (const item of itemsRes.data ?? []) {
    const product = Array.isArray(item.products) ? item.products[0] : item.products;
    products.add(storefrontName(product?.name ?? "Unknown product"), item.quantity);
    sizes.add(item.size, item.quantity);
    colors.add(item.color, item.quantity);
  }

  const failures = new Map<string, { jobs: number; failed: number }>();
  for (const job of jobs) {
    if (job.admin) continue;
    const entry = failures.get(job.kind) ?? { jobs: 0, failed: 0 };
    entry.jobs += 1;
    if (job.status === "failed" || job.status === "cancelled") entry.failed += 1;
    failures.set(job.kind, entry);
  }

  return {
    data: {
      truncated: [imagesRes, jobsRes, itemsRes, boughtRes].some((res) => (res.data?.length ?? 0) >= ROW_LIMIT),
      designs: images.length,
      designsBought: images.filter((image) => bought.has(image.id)).length,
      eras: eras.rows(),
      origins: origins.rows(),
      bodies: bodies.rows(),
      products: products.rows(),
      sizes: sizes.rows(),
      colors: colors.rows(),
      failures: Array.from(failures, ([kind, entry]) => ({ kind: kind as GenerationKind, ...entry })).sort(
        (a, b) => b.failed - a.failed
      ),
    },
    error: null,
  };
}
