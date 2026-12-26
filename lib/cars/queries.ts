import { cache } from "react";
import { createPublicClient } from "@/lib/supabase/public";
import { requireServiceClient } from "@/lib/supabase/storage";
import { carSlugSchema, type CarDraft, type CarPage } from "./model";

const TABLE = "car_pages";
const COLUMNS =
  "id, slug, name, short_name, intro, seo_title, seo_description, gift_copy, generations, images, sort_order, published_at, updated_at";

function toCar(row: object): CarPage {
  const car = row as CarPage;
  return { ...car, images: { ...car.images, products: car.images.products ?? {} } };
}

export const publishedCars = cache(async (): Promise<CarPage[]> => {
  const { data, error } = await createPublicClient()
    .from(TABLE)
    .select(COLUMNS)
    .not("published_at", "is", null)
    .order("sort_order")
    .order("name");
  if (error) {
    if (error.code === "PGRST205" || error.code === "42P01") return [];
    throw new Error("Could not load car pages");
  }
  return data.map(toCar);
});

export async function publishedCar(slug: string): Promise<CarPage | null> {
  if (!carSlugSchema.safeParse(slug).success) return null;
  return (await publishedCars()).find((car) => car.slug === slug) ?? null;
}

export async function listAdminCars(): Promise<{ data: CarPage[]; error: string | null }> {
  const { data, error } = await requireServiceClient().from(TABLE).select(COLUMNS).order("sort_order").order("name");
  return { data: (data ?? []).map(toCar), error: error?.message ?? null };
}

export async function getAdminCar(id: string): Promise<CarPage | null> {
  const { data, error } = await requireServiceClient().from(TABLE).select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data && toCar(data);
}

type SavedCar = Pick<CarPage, "id" | "updated_at" | "published_at">;
type SaveResult = { saved: SavedCar; error?: never } | { saved?: never; error: string };

const SAVED_COLUMNS = "id, updated_at, published_at";

function saveError(code: string | undefined): string {
  if (code === "23505") return "Another car already uses this address.";
  if (code === "23514") return "This car is missing something it needs to be published.";
  return "Could not save this car.";
}

export async function insertCar(car: CarDraft): Promise<SaveResult> {
  const db = requireServiceClient();
  const { data: last } = await db
    .from(TABLE)
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data, error } = await db
    .from(TABLE)
    .insert({ ...car, sort_order: (last?.sort_order ?? 0) + 1 })
    .select(SAVED_COLUMNS)
    .single();
  return error ? { error: saveError(error.code) } : { saved: data };
}

export async function updateCar(
  id: string,
  version: string,
  changes: CarDraft & Pick<CarPage, "published_at">
): Promise<SaveResult> {
  const { data, error } = await requireServiceClient()
    .from(TABLE)
    .update({ ...changes, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("updated_at", version)
    .select(SAVED_COLUMNS)
    .maybeSingle();
  if (error) return { error: saveError(error.code) };
  return data ? { saved: data } : { error: "This car changed in another tab. Reload the page and try again." };
}

export async function deleteDraftCar(id: string): Promise<CarPage | null> {
  const { data, error } = await requireServiceClient()
    .from(TABLE)
    .delete()
    .eq("id", id)
    .is("published_at", null)
    .select(COLUMNS)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data && toCar(data);
}

export async function reorderCars(ids: string[]): Promise<string | null> {
  const { error } = await requireServiceClient().rpc("reorder_car_pages", { p_ids: ids });
  return error?.message ?? null;
}
