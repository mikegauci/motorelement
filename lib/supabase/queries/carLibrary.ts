import { requireServiceClient } from "@/lib/supabase/storage";
import { orIlike, type ListParams, type ListResult } from "@/lib/admin/list";
import { CAR_LIBRARY_BUCKET, carThumbPath } from "@/lib/carLibrary/storage";
import type {
  CarPhoto,
  CarPhotoAngle,
  CarPhotoPermission,
} from "@/lib/carLibrary/options";

const URL_SECONDS = 3600;
const TABLE = "car_library_photos";

interface CarPhotoRow {
  id: string;
  storage_path: string;
  title: string;
  make: string | null;
  model: string | null;
  year: string | null;
  color: string | null;
  angle: CarPhotoAngle | null;
  permission: CarPhotoPermission;
  has_watermark: boolean;
  has_visible_plate: boolean;
  notes: string | null;
  width: number;
  height: number;
  bytes: number;
}

interface CarPhotoDetails {
  title: string;
  make: string | null;
  model: string | null;
  year: string | null;
  color: string | null;
  angle: CarPhotoAngle | null;
  permission: CarPhotoPermission;
  has_watermark: boolean;
  has_visible_plate: boolean;
  notes: string | null;
}

function downloadName(row: CarPhotoRow) {
  const slug = [row.title, row.color]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${slug || "car"}.${row.storage_path.split(".").pop()}`;
}

async function signUrls(rows: CarPhotoRow[]) {
  if (rows.length === 0) return new Map<string, string>();
  const { data, error } = await requireServiceClient()
    .storage.from(CAR_LIBRARY_BUCKET)
    .createSignedUrls(
      rows.flatMap((row) => [row.storage_path, carThumbPath(row.id)]),
      URL_SECONDS
    );
  if (error) console.error("[car-library] signing failed", error.message);
  return new Map((data ?? []).map((entry) => [entry.path ?? "", entry.signedUrl]));
}

export async function listCarMakes(): Promise<string[]> {
  const { data } = await requireServiceClient()
    .from(TABLE)
    .select("make")
    .not("make", "is", null)
    .order("make");
  return Array.from(new Set((data ?? []).map((row) => row.make as string)));
}

export async function listCarPhotos(
  params: ListParams<"make" | "permission" | "flag">
): Promise<{ data: ListResult<CarPhoto>; error: null } | { data: null; error: string }> {
  let query = requireServiceClient()
    .from(TABLE)
    .select(
      "id, storage_path, title, make, model, year, color, angle, permission, has_watermark, has_visible_plate, notes, width, height, bytes",
      { count: "exact" }
    );

  const { make, permission, flag } = params.filters;
  if (make) query = query.eq("make", make);
  if (permission) query = query.eq("permission", permission);
  if (flag === "plate") query = query.eq("has_visible_plate", true);
  if (flag === "watermark") query = query.eq("has_watermark", true);
  if (flag === "clean") query = query.eq("has_visible_plate", false).eq("has_watermark", false);
  for (const word of params.q.split(/\s+/)) {
    const search = orIlike(["title", "make", "model", "year", "color", "notes"], word);
    if (search) query = query.or(search);
  }

  const { data, error, count } = await query
    .order(params.sort.column, { ascending: params.sort.ascending })
    .order("id")
    .range(params.from, params.to);
  if (error) return { data: null, error: error.message };

  const rows = data as CarPhotoRow[];
  const urls = await signUrls(rows);
  return {
    data: {
      total: count ?? 0,
      rows: rows.map((row) => {
        const viewUrl = urls.get(row.storage_path) || null;
        return {
          id: row.id,
          title: row.title,
          make: row.make,
          model: row.model,
          year: row.year,
          color: row.color,
          angle: row.angle,
          permission: row.permission,
          hasWatermark: row.has_watermark,
          hasVisiblePlate: row.has_visible_plate,
          notes: row.notes,
          width: row.width,
          height: row.height,
          bytes: row.bytes,
          thumbUrl: urls.get(carThumbPath(row.id)) || viewUrl,
          viewUrl,
          downloadUrl: viewUrl
            ? `${viewUrl}&download=${encodeURIComponent(downloadName(row))}`
            : null,
        };
      }),
    },
    error: null,
  };
}

export async function insertCarPhoto(row: {
  id: string;
  storage_path: string;
  original_filename: string;
  title: string;
  width: number;
  height: number;
  bytes: number;
}) {
  const { error } = await requireServiceClient().from(TABLE).insert(row);
  return error?.message ?? null;
}

export async function updateCarPhoto(id: string, details: CarPhotoDetails) {
  const { data, error } = await requireServiceClient()
    .from(TABLE)
    .update({ ...details, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) return error.message;
  return data ? null : "Photo not found.";
}

export async function deleteCarPhoto(id: string) {
  const { data, error } = await requireServiceClient()
    .from(TABLE)
    .delete()
    .eq("id", id)
    .select("storage_path")
    .maybeSingle();
  if (error) throw error;
  return (data?.storage_path as string | undefined) ?? null;
}
