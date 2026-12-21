import { storefrontName } from "@/lib/shop/productNames";
import { createClient } from "@/lib/supabase/server";
import { createPublicClient } from "@/lib/supabase/public";
import { buildPublicUrl, requireServiceClient } from "@/lib/supabase/storage";
import { PAID_ORDER_STATUSES } from "@/lib/shop/downloadArtwork";
import { GENERATION_BUCKETS } from "@/lib/supabase/queries/generations";
import type { ListParams, ListResult } from "@/lib/admin/list";
import type { OrderItemCustomization } from "@/types/order";

export type CornerReviewStatus = "pending" | "approved" | "featured" | "rejected";

export const CORNER_REVIEW_STATUSES: CornerReviewStatus[] = [
  "pending",
  "approved",
  "featured",
  "rejected",
];

export interface CornerBuild {
  status: "approved" | "rejected";
  featured: boolean;
  firstName: string | null;
  carLabel: string | null;
  photoUrl: string | null;
  mockupUrl: string | null;
  reviewedAt: string;
}

export interface CornerItem {
  itemId: string;
  orderId: string;
  orderStatus: string;
  orderedAt: string;
  productName: string;
  illustrationMode: "ai" | "designer";
  shippingName: string | null;
  customization: OrderItemCustomization;
  illustrationUrl: string | null;
  build: CornerBuild | null;
}

interface PublicCornerBuild {
  id: string;
  featured: boolean;
  firstName: string;
  carLabel: string;
  photoUrl: string;
  mockupUrl: string;
}

type QueryResult<T> = { data: T; error: null } | { data: null; error: string };

const CORNER_ITEM_SELECT =
  "id, illustration_mode, customization, front_artwork_url, products(name), orders!inner(id, status, created_at, shipping_address), generated_car_images(storage_path), customers_corner_builds(status, featured, first_name, car_label, photo_url, mockup_url, reviewed_at)";

type BuildRow = {
  status: string;
  featured: boolean;
  first_name: string | null;
  car_label: string | null;
  photo_url: string | null;
  mockup_url: string | null;
  reviewed_at: string;
};

type CornerItemRow = {
  id: string;
  illustration_mode: string;
  customization: unknown;
  front_artwork_url: string | null;
  products: { name: string } | null;
  orders: {
    id: string;
    status: string;
    created_at: string;
    shipping_address: { name?: string | null } | null;
  };
  generated_car_images: { storage_path: string } | null;
  customers_corner_builds: BuildRow | BuildRow[] | null;
};

function toBuild(value: CornerItemRow["customers_corner_builds"]): CornerBuild | null {
  const row = Array.isArray(value) ? value[0] : value;
  if (!row) return null;
  return {
    status: row.status === "approved" ? "approved" : "rejected",
    featured: row.featured,
    firstName: row.first_name,
    carLabel: row.car_label,
    photoUrl: row.photo_url,
    mockupUrl: row.mockup_url,
    reviewedAt: row.reviewed_at,
  };
}

function toCornerItem(row: CornerItemRow): CornerItem {
  const customization = (row.customization ?? {}) as OrderItemCustomization;
  return {
    itemId: row.id,
    orderId: row.orders.id,
    orderStatus: row.orders.status,
    orderedAt: row.orders.created_at,
    productName: storefrontName(row.products?.name ?? "Product"),
    illustrationMode: row.illustration_mode === "designer" ? "designer" : "ai",
    shippingName: row.orders.shipping_address?.name ?? null,
    customization,
    illustrationUrl: row.generated_car_images
      ? buildPublicUrl(GENERATION_BUCKETS.car.bucket, row.generated_car_images.storage_path)
      : customization.aiArtworkUrl ?? row.front_artwork_url,
    build: toBuild(row.customers_corner_builds),
  };
}

export async function listCornerItems(
  params: ListParams<"status">
): Promise<QueryResult<ListResult<CornerItem>>> {
  const supabase = await createClient();
  const status = (params.filters.status ?? "pending") as CornerReviewStatus;
  const select =
    status === "pending"
      ? CORNER_ITEM_SELECT
      : CORNER_ITEM_SELECT.replace("customers_corner_builds(", "customers_corner_builds!inner(");

  let query = supabase
    .from("order_items")
    .select(select, { count: "exact" })
    .eq("customers_corner_opt_in", true)
    .in("orders.status", PAID_ORDER_STATUSES);

  if (status === "pending") query = query.is("customers_corner_builds", null);
  if (status === "approved") query = query.eq("customers_corner_builds.status", "approved");
  if (status === "featured") {
    query = query
      .eq("customers_corner_builds.status", "approved")
      .eq("customers_corner_builds.featured", true);
  }
  if (status === "rejected") query = query.eq("customers_corner_builds.status", "rejected");

  const { data, error, count } = await query
    .order("orders(created_at)", { ascending: false })
    .order("id")
    .range(params.from, params.to);

  if (error) return { data: null, error: error.message };
  return {
    data: {
      rows: (data as unknown as CornerItemRow[]).map(toCornerItem),
      total: count ?? 0,
    },
    error: null,
  };
}

export async function getCornerItemForReview(itemId: string): Promise<CornerItem | null> {
  const { data } = await requireServiceClient()
    .from("order_items")
    .select(CORNER_ITEM_SELECT)
    .eq("id", itemId)
    .eq("customers_corner_opt_in", true)
    .in("orders.status", PAID_ORDER_STATUSES)
    .maybeSingle();
  return data ? toCornerItem(data as unknown as CornerItemRow) : null;
}

export async function saveCornerBuild(
  itemId: string,
  values: {
    status: "approved" | "rejected";
    featured: boolean;
    firstName: string | null;
    carLabel: string | null;
    photoUrl: string | null;
    mockupUrl: string | null;
    reviewedBy: string;
  }
): Promise<string | null> {
  const { error } = await requireServiceClient()
    .from("customers_corner_builds")
    .upsert(
      {
        order_item_id: itemId,
        status: values.status,
        featured: values.featured,
        first_name: values.firstName,
        car_label: values.carLabel,
        photo_url: values.photoUrl,
        mockup_url: values.mockupUrl,
        reviewed_by: values.reviewedBy,
        reviewed_at: new Date().toISOString(),
      },
      { onConflict: "order_item_id" }
    );
  return error ? error.message : null;
}

export async function setCornerBuildFeatured(
  itemId: string,
  featured: boolean
): Promise<string | null> {
  const { data, error } = await requireServiceClient()
    .from("customers_corner_builds")
    .update({ featured })
    .eq("order_item_id", itemId)
    .eq("status", "approved")
    .select("id");
  if (error) return error.message;
  return data.length === 0 ? "Approve the build first." : null;
}

export async function getPublicCornerBuilds(
  { featuredOnly = false, limit = 60 }: { featuredOnly?: boolean; limit?: number } = {}
): Promise<PublicCornerBuild[]> {
  let query = createPublicClient()
    .from("customers_corner_builds")
    .select("id, featured, first_name, car_label, photo_url, mockup_url, reviewed_at");
  if (featuredOnly) query = query.eq("featured", true);
  const { data, error } = await query
    .order("featured", { ascending: false })
    .order("reviewed_at", { ascending: false })
    .limit(limit);
  if (error) {
    console.error("[customers-corner] public builds failed", error.message);
    return [];
  }
  return data.flatMap((row) =>
    row.first_name && row.car_label && row.photo_url && row.mockup_url
      ? [
          {
            id: row.id,
            featured: row.featured,
            firstName: row.first_name,
            carLabel: row.car_label,
            photoUrl: row.photo_url,
            mockupUrl: row.mockup_url,
          },
        ]
      : []
  );
}
