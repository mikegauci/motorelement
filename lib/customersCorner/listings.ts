import { randomInt } from "node:crypto";
import { orIlike, type ListParams } from "@/lib/admin/list";
import { PAID_ORDER_STATUSES } from "@/lib/shop/downloadArtwork";
import type { PrintSide } from "@/lib/shop/oppositeSide";
import { parseCarTags } from "@/lib/shop/recommendations";
import { getOrderById } from "@/lib/supabase/queries/orders";
import { getProductById } from "@/lib/supabase/queries/products";
import { allRows } from "@/lib/supabase/pages";
import { createPublicClient } from "@/lib/supabase/public";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Order, OrderItem } from "@/types/order";
import { createListingArtwork, deleteListingArtwork, type ListingArtwork } from "./artwork";
import { carName, isCornerBrand } from "./brands";
import type { ListingDetails } from "./details";
import type { Json } from "@/types/supabase";
import type { ListingType } from "./path";
import type { CornerAccess } from "./settings";

const TABLE = "customers_corner_listings";
const PUBLIC_COLUMNS =
  "id,slug,brand,model,year,first_name,instagram,product_types,color,main_side,two_sided,landscape,created_at,updated_at";
const ADMIN_COLUMNS = `${PUBLIC_COLUMNS},order_item_id,customer_id,link_code,google_shopping,listed_by,status,taken_down_at,taken_down_reason`;
const SLUG_CHARACTERS = "abcdefghijkmnpqrstuvwxyz23456789";
const SLUG_SUFFIX_LENGTH = 5;
const SITEMAP_BATCH = 1000;
const CHECK_VIOLATION = "23514";
const LOCK_NOT_AVAILABLE = "55P03";
const UNIQUE_VIOLATION = "23505";

export const LISTINGS_PER_PAGE = 24;

export class ListingError extends Error {}
export class ListingBusyError extends ListingError {}

export interface CornerListing {
  id: string;
  slug: string;
  brand: string;
  model: string;
  year: number | null;
  first_name: string;
  instagram: string | null;
  product_types: ListingType[];
  color: string | null;
  main_side: PrintSide;
  two_sided: boolean;
  landscape: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminListing extends CornerListing {
  order_item_id: string;
  customer_id: string | null;
  link_code: string;
  google_shopping: boolean;
  listed_by: "owner" | "staff";
  status: "live" | "taken_down";
  taken_down_at: string | null;
  taken_down_reason: "staff" | "order" | "owner" | null;
}

type OpenAccess = Exclude<CornerAccess, "closed">;

const reader = (access: OpenAccess) => (access === "open" ? createPublicClient() : requireServiceClient());

function saveError(error: { code?: string; message: string }) {
  if (error.code === CHECK_VIOLATION) {
    return new ListingError("This order was refunded, cancelled or anonymised, so its design can't be listed.");
  }
  if (error.code === LOCK_NOT_AVAILABLE) return new ListingBusyError("This order is being changed. Try again in a moment.");
  if (error.code === UNIQUE_VIOLATION) return new ListingError("This design is already listed.");
  return new Error(`Corner listing: ${error.message}`);
}

export async function cornerListings(access: OpenAccess, { brand, page = 1 }: { brand?: string; page?: number } = {}) {
  const from = (page - 1) * LISTINGS_PER_PAGE;
  let query = reader(access).from(TABLE).select(PUBLIC_COLUMNS, { count: "exact" }).eq("status", "live");
  if (brand) query = query.eq("brand", brand);
  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, from + LISTINGS_PER_PAGE - 1);
  if (error) {
    if (error.code === "PGRST103") return { listings: [], total: 0 };
    throw new Error(`Corner listings: ${error.message}`);
  }
  return { listings: data as unknown as CornerListing[], total: count ?? 0 };
}

export async function cornerBrands(access: OpenAccess) {
  const { data, error } = await reader(access).rpc("customers_corner_brands");
  if (error) throw new Error(`Corner brands: ${error.message}`);
  return data;
}

export async function cornerListing(access: OpenAccess, slug: string): Promise<CornerListing | null> {
  const { data, error } = await reader(access).from(TABLE).select(PUBLIC_COLUMNS).eq("slug", slug).eq("status", "live").maybeSingle();
  if (error) throw new Error(`Corner listing: ${error.message}`);
  return data as unknown as CornerListing | null;
}

export async function sitemapListings() {
  const rows: Pick<CornerListing, "slug" | "brand" | "updated_at">[] = [];
  for (;;) {
    const { data, error } = await createPublicClient()
      .from(TABLE)
      .select("slug,brand,updated_at")
      .eq("status", "live")
      .order("created_at", { ascending: false })
      .order("id")
      .range(rows.length, rows.length + SITEMAP_BATCH - 1);
    if (error) throw new Error(`Corner sitemap: ${error.message}`);
    rows.push(...data);
    if (data.length < SITEMAP_BATCH) return rows;
  }
}

export async function shoppingListings(): Promise<CornerListing[]> {
  return allRows<CornerListing>("Corner feed", (from, to) => requireServiceClient()
    .from(TABLE)
    .select(PUBLIC_COLUMNS)
    .eq("status", "live")
    .eq("google_shopping", true)
    .order("created_at").order("id").range(from, to)
    .returns<CornerListing[]>());
}

export async function listingArtwork(slug: string) {
  const { data, error } = await requireServiceClient()
    .from(TABLE)
    .select("artwork,main_side")
    .eq("slug", slug)
    .eq("status", "live")
    .maybeSingle();
  if (error) throw new Error(`Corner preview: ${error.message}`);
  return data && { artwork: data.artwork as unknown as ListingArtwork, mainSide: data.main_side as PrintSide };
}

export function isListable(order: Order, item: OrderItem): boolean {
  const lineKind = item.customization?.lineKind;
  return (
    PAID_ORDER_STATUSES.includes(order.status) &&
    !!order.paidAt &&
    !order.offerParentId &&
    !lineKind &&
    !item.customization?.listing &&
    (item.illustrationMode !== "designer" || !!item.artworkApprovedAt) &&
    !!(item.frontArtworkUrl || item.backArtworkUrl)
  );
}

async function listableItem(itemId: string) {
  const { data: row, error } = await requireServiceClient().from("order_items").select("order_id").eq("id", itemId).maybeSingle();
  if (error) throw new Error(`Corner order item: ${error.message}`);
  if (!row) throw new ListingError("This order item no longer exists.");
  const { data: order, error: orderError } = await getOrderById(row.order_id);
  if (orderError) throw new Error(`Corner order: ${orderError}`);
  const item = order?.items?.find(({ id }) => id === itemId);
  if (!order || !item || !isListable(order, item)) {
    throw new ListingError("Only finished designs from paid orders can be listed.");
  }
  const { data: product } = await getProductById(item.productId);
  if (!product) throw new ListingError("The product for this item no longer exists.");
  return { order, item, product };
}

export async function suggestedBrand(item: OrderItem) {
  if (!item.generatedCarImageId) return "";
  const { data } = await requireServiceClient()
    .from("generated_car_images")
    .select("tags")
    .eq("id", item.generatedCarImageId)
    .maybeSingle();
  const make = parseCarTags(data?.tags)?.make;
  return make && isCornerBrand(make) ? make : "";
}

export async function listingDraft(itemId: string) {
  const { order, item, product } = await listableItem(itemId);
  return {
    order,
    item,
    product,
    suggested: {
      brand: await suggestedBrand(item),
      first_name: order.shippingAddress?.name?.trim().split(/\s+/)[0] ?? "",
    },
  };
}

export async function listingIdsForItems(itemIds: string[]): Promise<Map<string, string>> {
  if (itemIds.length === 0) return new Map();
  const { data, error } = await requireServiceClient().from(TABLE).select("id,order_item_id").in("order_item_id", itemIds);
  if (error) {
    console.error("[customers-corner] order listings failed", error.message);
    return new Map();
  }
  return new Map(data.map((row) => [row.order_item_id, row.id]));
}

function newSlug(details: Pick<ListingDetails, "brand" | "model" | "year">) {
  const name = carName(details)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const suffix = Array.from({ length: SLUG_SUFFIX_LENGTH }, () => SLUG_CHARACTERS[randomInt(SLUG_CHARACTERS.length)]).join("");
  return [name, suffix].filter(Boolean).join("-");
}

type FeeClaim = { id: string; attempts: number };

export async function publishFeeListing(fee: FeeClaim, listing: Json) {
  const { data, error } = await requireServiceClient().rpc("publish_corner_fee", {
    p_fee_id: fee.id,
    p_attempt: fee.attempts,
    p_listing: listing,
  });
  if (error?.code === "P0001") throw new ListingError("The fee or listing changed. Refresh and check it.");
  if (error) throw saveError(error);
  return data;
}

export async function createListing(
  itemId: string,
  details: ListingDetails,
  options: { listedBy: "staff" } | { listedBy: "owner"; fee: FeeClaim }
): Promise<{ id: string; slug: string }> {
  const { order, item, product } = await listableItem(itemId);
  if ((await listingIdsForItems([itemId])).size > 0) throw new ListingError("This design is already listed.");
  const { artwork, ...sides } = await createListingArtwork(item, product.type);
  const preview = { ...sides, artwork: { ...artwork }, slug: newSlug(details), color: item.color };
  if (options.listedBy === "owner") {
    // The orphan sweep handles uncommitted previews, including ambiguous network failures.
    const id = await publishFeeListing(options.fee, preview);
    return { id, slug: preview.slug };
  }
  const { data, error } = await requireServiceClient()
    .from(TABLE)
    .insert({
      ...details,
      ...preview,
      order_item_id: itemId,
      customer_id: order.customerId,
      listed_by: "staff",
      owner_agreed_at: new Date().toISOString(),
    })
    .select("id,slug")
    .single();
  if (error) {
    await deleteListingArtwork(artwork);
    throw saveError(error);
  }
  return data;
}

export async function listingsForItems(itemIds: string[]): Promise<AdminListing[]> {
  if (itemIds.length === 0) return [];
  const { data, error } = await requireServiceClient().from(TABLE).select(ADMIN_COLUMNS).in("order_item_id", itemIds);
  if (error) throw new Error(`Corner listings: ${error.message}`);
  return data as unknown as AdminListing[];
}

export async function updateListing(id: string, details: ListingDetails) {
  const { data, error } = await requireServiceClient()
    .from(TABLE)
    .update({ ...details, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("id");
  if (error) throw saveError(error);
  if (data.length === 0) throw new ListingError("This listing no longer exists.");
}

export async function setGoogleShopping(id: string, enabled: boolean) {
  const { data, error } = await requireServiceClient().from(TABLE).update({ google_shopping: enabled }).eq("id", id).select("id");
  if (error) throw saveError(error);
  if (data.length === 0) throw new ListingError("This listing no longer exists.");
}

export async function takeDownListing(id: string, reason: "staff" | "owner"): Promise<boolean> {
  const db = requireServiceClient();
  const { data: current, error: readError } = await db.from(TABLE).select("artwork").eq("id", id).eq("status", "live").maybeSingle();
  if (readError) throw new Error(`Corner listing: ${readError.message}`);
  if (!current) return false;
  const now = new Date().toISOString();
  const { data, error } = await db
    .from(TABLE)
    .update({ status: "taken_down", taken_down_reason: reason, taken_down_at: now, artwork: null, updated_at: now })
    .eq("id", id)
    .eq("status", "live")
    .select("id");
  if (error) throw saveError(error);
  if (data.length === 0) return false;
  await deleteListingArtwork(current.artwork as unknown as ListingArtwork);
  return true;
}

export async function restoreListing(id: string) {
  const db = requireServiceClient();
  const { data: current, error: readError } = await db.from(TABLE).select("order_item_id,status").eq("id", id).maybeSingle();
  if (readError) throw new Error(`Corner listing: ${readError.message}`);
  if (current?.status !== "taken_down") throw new ListingError("This listing is already live.");
  const { item, product } = await listableItem(current.order_item_id);
  const { artwork, ...sides } = await createListingArtwork(item, product.type);
  const { data, error } = await db
    .from(TABLE)
    .update({
      ...sides,
      artwork: { ...artwork },
      status: "live",
      taken_down_reason: null,
      taken_down_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("status", "taken_down")
    .select("id");
  if (error || data.length === 0) {
    await deleteListingArtwork(artwork);
    throw error ? saveError(error) : new ListingError("This listing just changed. Reload the page.");
  }
}

export async function listAdminListings(params: ListParams<"status">) {
  let query = requireServiceClient().from(TABLE).select(ADMIN_COLUMNS, { count: "exact" });
  if (params.filters.status) query = query.eq("status", params.filters.status);
  const search = params.q ? orIlike(["brand", "model", "first_name", "instagram", "slug"], params.q.replace(/^@/, "")) : null;
  if (search) query = query.or(search);
  const { data, error, count } = await query.order("created_at", { ascending: false }).order("id").range(params.from, params.to);
  if (error) throw new Error(error.message);
  return { rows: data as unknown as AdminListing[], total: count ?? 0 };
}

export async function getAdminListing(id: string): Promise<(AdminListing & { order_id: string }) | null> {
  const db = requireServiceClient();
  const { data, error } = await db.from(TABLE).select(ADMIN_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const listing = data as unknown as AdminListing;
  const { data: item, error: itemError } = await db.from("order_items").select("order_id").eq("id", listing.order_item_id).single();
  if (itemError) throw new Error(itemError.message);
  return { ...listing, order_id: item.order_id };
}
