import { ARTWORK, artworkObject, artworkUrl } from "@/lib/downloads/artwork";
import { buildPublicUrl, requireServiceClient } from "@/lib/supabase/storage";
import type { ListParams, ListResult } from "@/lib/admin/list";

const ARTWORK_BUCKET = "artwork";

export const ARTWORK_VIEWS = ["designs", "other"] as const;
export type ArtworkView = (typeof ARTWORK_VIEWS)[number];

const MAX_DEPTH = 3;
const LEGACY_BACKGROUNDS_FOLDER = "backgrounds";

const DESIGN_FOLDERS: Record<string, ArtworkRole> = {
  prints: "print",
  text: "text",
  mockups: "mockup",
};
const LEGACY_FOLDER = "exports";
const LEGACY_BATCH_MS = 30000;
const PUBLIC_PATH_PATTERN = /\/storage\/v1\/object\/public\/artwork\/([^"?\s\\]+)/g;

export type ArtworkRole = "print" | "text" | "mockup" | "front" | "back";

export interface ArtworkFile {
  path: string;
  folder: string;
  kind: string | null;
  url: string;
  bytes: number;
  createdAt: string;
}

export interface ArtworkDesignFile extends ArtworkFile {
  role: ArtworkRole;
}

export interface ArtworkDesign {
  key: string;
  createdAt: string;
  legacy: boolean;
  previewUrl: string;
  files: ArtworkDesignFile[];
  orders: { itemId: string; orderId: string }[];
}

type QueryResult<T> = { data: T; error: null } | { data: null; error: string };

type StorageEntry = {
  name: string;
  id: string | null;
  created_at?: string | null;
  metadata?: { size?: number } | null;
};

type ListedFile = StorageEntry & { path: string; bucket: string };

type OrderItemRef = {
  id: string;
  order_id: string;
  front_artwork_url: string | null;
  back_artwork_url: string | null;
  customization: unknown;
};

const ROLE_ORDER: ArtworkRole[] = ["mockup", "print", "front", "text", "back"];

async function collectFiles(prefix: string, depth: number, bucket: string): Promise<ListedFile[]> {
  const storage = requireServiceClient().storage.from(bucket);
  const { data, error } = await storage.list(prefix, { limit: 1000, sortBy: { column: "name", order: "asc" } });
  if (error) throw new Error(error.message);
  const files: ListedFile[] = [];
  const nested: Promise<ListedFile[]>[] = [];
  for (const entry of data ?? []) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.id) {
      if (entry.name !== ".emptyFolderPlaceholder") files.push({ ...entry, path, bucket });
    } else if (depth < MAX_DEPTH) {
      nested.push(collectFiles(path, depth + 1, bucket));
    }
  }
  const children = await Promise.all(nested);
  return files.concat(...children);
}

function pathFromUrl(url: string | null): string | null {
  if (!url) return null;
  const object = artworkObject(url, true);
  if (object) return object.path;
  const match = /\/storage\/v1\/object\/public\/artwork\/([^?]+)/.exec(url);
  return match ? decodeURIComponent(match[1]) : null;
}

function pathsInJson(value: unknown): string[] {
  const text = JSON.stringify(value ?? null);
  return Array.from(text.matchAll(PUBLIC_PATH_PATTERN), (match) => decodeURIComponent(match[1]));
}

async function loadFiles(): Promise<ArtworkFile[]> {
  const [entries, privateFiles, artworkRows] = await Promise.all([
    collectFiles("", 0, ARTWORK_BUCKET),
    collectFiles("", 0, ARTWORK),
    requireServiceClient().from("artwork").select("storage_path, metadata"),
  ]);
  const kinds = new Map<string, string>();
  for (const row of artworkRows.data ?? []) {
    const kind = (row.metadata as { kind?: unknown } | null)?.kind;
    if (typeof kind === "string") kinds.set(row.storage_path, kind);
  }
  return entries.concat(privateFiles)
    .map((entry) => ({
      path: entry.path,
      folder: entry.path.split("/")[0],
      kind: kinds.get(entry.path) ?? null,
      url: entry.bucket === ARTWORK ? artworkUrl(entry.path) : buildPublicUrl(ARTWORK_BUCKET, entry.path),
      bytes: entry.metadata?.size ?? 0,
      createdAt: entry.created_at ?? "",
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.path.localeCompare(b.path));
}

async function loadOrderRefs() {
  const { data, error } = await requireServiceClient()
    .from("order_items")
    .select("id, order_id, front_artwork_url, back_artwork_url, customization");
  if (error) throw new Error(error.message);
  const byPath = new Map<string, { item: OrderItemRef; role: ArtworkRole }>();
  for (const item of (data ?? []) as OrderItemRef[]) {
    const front = pathFromUrl(item.front_artwork_url);
    const back = pathFromUrl(item.back_artwork_url);
    if (front) byPath.set(front, { item, role: "front" });
    if (back) byPath.set(back, { item, role: "back" });
    for (const path of pathsInJson(item.customization)) {
      if (!byPath.has(path)) byPath.set(path, { item, role: "mockup" });
    }
  }
  return byPath;
}

function stem(path: string) {
  const name = path.split("/").pop() ?? path;
  return name.replace(/\.[^.]+$/, "");
}

function uploadBatchKeys(files: ArtworkFile[], refs: Awaited<ReturnType<typeof loadOrderRefs>>) {
  const loose = files
    .filter((file) => file.folder === LEGACY_FOLDER && !refs.has(file.path) && file.createdAt)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const keys = new Map<string, string>();
  let batchKey = "";
  let batchStart = 0;
  let batchHasMockup = false;
  for (const file of loose) {
    const time = Date.parse(file.createdAt);
    const isMockup = file.path.endsWith(".jpg");
    if (!batchKey || time - batchStart > LEGACY_BATCH_MS || (isMockup && batchHasMockup)) {
      batchKey = `batch:${file.path}`;
      batchStart = time;
      batchHasMockup = false;
    }
    batchHasMockup ||= isMockup;
    keys.set(file.path, batchKey);
  }
  return keys;
}

function buildDesigns(files: ArtworkFile[], refs: Awaited<ReturnType<typeof loadOrderRefs>>) {
  const groups = new Map<string, ArtworkDesign>();
  const batches = uploadBatchKeys(files, refs);
  for (const file of files) {
    const designRole = DESIGN_FOLDERS[file.folder];
    const legacy = file.folder === LEGACY_FOLDER;
    if (!designRole && !legacy) continue;
    const ref = refs.get(file.path);
    let key: string;
    let role: ArtworkRole;
    if (designRole) {
      key = `design:${stem(file.path)}`;
      role = designRole;
    } else {
      key = ref ? `item:${ref.item.id}` : batches.get(file.path) ?? `file:${file.path}`;
      role = ref?.role ?? (file.path.endsWith(".jpg") ? "mockup" : "print");
    }
    const group = groups.get(key) ?? {
      key,
      createdAt: file.createdAt,
      legacy,
      previewUrl: file.url,
      files: [],
      orders: [],
    };
    group.files.push({ ...file, role });
    if (file.createdAt > group.createdAt) group.createdAt = file.createdAt;
    if (ref && !group.orders.some((order) => order.itemId === ref.item.id)) {
      group.orders.push({ itemId: ref.item.id, orderId: ref.item.order_id });
    }
    groups.set(key, group);
  }
  for (const group of Array.from(groups.values())) {
    if (group.key.startsWith("batch:")) {
      const prints = group.files.filter((file) => file.role === "print");
      const largest = prints.reduce<ArtworkDesignFile | null>(
        (best, file) => (!best || file.bytes > best.bytes ? file : best),
        null
      );
      for (const file of prints) if (file !== largest) file.role = "text";
    }
    group.files.sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
    group.previewUrl = group.files[0].url;
  }
  return Array.from(groups.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listArtworkDesigns(
  params: ListParams
): Promise<QueryResult<ListResult<ArtworkDesign>>> {
  try {
    const [files, refs] = await Promise.all([loadFiles(), loadOrderRefs()]);
    const designs = buildDesigns(files, refs);
    return {
      data: { rows: designs.slice(params.from, params.to + 1), total: designs.length },
      error: null,
    };
  } catch (error) {
    return { data: null, error: error instanceof Error ? error.message : "Failed to list artwork" };
  }
}

export async function listOtherArtworkFiles(
  params: ListParams
): Promise<QueryResult<ListResult<ArtworkFile>>> {
  try {
    const files = (await loadFiles()).filter(
      (file) =>
        !DESIGN_FOLDERS[file.folder] &&
        file.folder !== LEGACY_FOLDER &&
        file.folder !== LEGACY_BACKGROUNDS_FOLDER
    );
    return {
      data: { rows: files.slice(params.from, params.to + 1), total: files.length },
      error: null,
    };
  } catch (error) {
    return { data: null, error: error instanceof Error ? error.message : "Failed to list artwork" };
  }
}
