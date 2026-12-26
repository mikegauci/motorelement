import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { getSessionUser } from "@/lib/auth/admin";
import { captureServerError } from "@/lib/observability/server";
import { getProductBySlug } from "@/lib/supabase/queries/products";
import { requireServiceClient } from "@/lib/supabase/storage";
import { isSharedDesignToken, OWN_LINKS_MAX, type SharedDesignEvent, type SharedTheme } from "./path";
import { renderSharePicture } from "./picture";

const BUCKET = "shared-designs";
const TOKEN_CHARACTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const TOKEN_LENGTH = 12;

export class UnknownProductError extends Error {}

export interface SharedDesign {
  id: string;
  token: string;
  productId: string | null;
  picturePath: string;
  theme: SharedTheme;
}

const bucket = () => requireServiceClient().storage.from(BUCKET);
const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");
const newToken = () =>
  Array.from({ length: TOKEN_LENGTH }, () => TOKEN_CHARACTERS[randomInt(TOKEN_CHARACTERS.length)]).join("");

function sameKey(key: unknown, hash: string) {
  return typeof key === "string" && timingSafeEqual(Buffer.from(hashKey(key)), Buffer.from(hash));
}

async function signedInCustomerId() {
  const user = await getSessionUser().catch(() => null);
  if (!user?.email) return null;
  const { data } = await requireServiceClient()
    .from("customers")
    .select("id")
    .eq("email", user.email.toLowerCase())
    .maybeSingle();
  return data?.id ?? null;
}

export async function createSharedDesign(artwork: Buffer, productSlug: string) {
  const { data: product } = await getProductBySlug(productSlug);
  if (!product) throw new UnknownProductError("Unknown product.");
  const [{ picture, theme }, customerId] = await Promise.all([renderSharePicture(artwork), signedInCustomerId()]);

  const path = `${randomUUID()}.jpg`;
  const upload = await bucket().upload(path, picture, { contentType: "image/jpeg" });
  if (upload.error) throw new Error(`Shared picture upload: ${upload.error.message}`);

  const token = newToken();
  const key = randomBytes(24).toString("base64url");
  const { error } = await requireServiceClient().from("shared_designs").insert({
    token,
    remove_key_hash: hashKey(key),
    product_id: product.id,
    picture_path: path,
    theme,
    customer_id: customerId,
  });
  if (error) {
    await bucket().remove([path]);
    throw new Error(`Shared design insert: ${error.message}`);
  }
  return { token, key };
}

export async function findSharedDesign(token: string): Promise<SharedDesign | null> {
  if (!isSharedDesignToken(token)) return null;
  const { data, error } = await requireServiceClient()
    .from("shared_designs")
    .select("id,token,product_id,picture_path,theme")
    .eq("token", token)
    .is("removed_at", null)
    .maybeSingle();
  if (error) throw new Error(`Shared design: ${error.message}`);
  if (!data?.picture_path) return null;
  return {
    id: data.id,
    token: data.token,
    productId: data.product_id,
    picturePath: data.picture_path,
    theme: data.theme as SharedTheme,
  };
}

export async function downloadSharedPicture({ picturePath }: Pick<SharedDesign, "picturePath">) {
  const { data, error } = await bucket().download(picturePath);
  if (error) return null;
  return data ? Buffer.from(await data.arrayBuffer()) : null;
}

async function removeDesign(id: string, picturePath: string, removedBy: "customer" | "staff") {
  const { error } = await requireServiceClient()
    .from("shared_designs")
    .update({ removed_at: new Date().toISOString(), removed_by: removedBy, picture_path: null })
    .eq("id", id)
    .is("removed_at", null);
  if (error) throw new Error(`Shared design removal: ${error.message}`);
  const { error: fileError } = await bucket().remove([picturePath]);
  if (fileError) await captureServerError(new Error(fileError.message), "shared_designs", { step: "remove_picture" });
}

async function verifiedOwnDesigns(links: { token: string; key: unknown }[]) {
  if (links.length === 0) return [];
  const { data, error } = await requireServiceClient()
    .from("shared_designs")
    .select("id,token,remove_key_hash,picture_path")
    .in("token", links.map(({ token }) => token));
  if (error) throw new Error(`Own shared designs: ${error.message}`);
  return data.filter((row) => links.some(({ token, key }) => token === row.token && sameKey(key, row.remove_key_hash)));
}

export async function removeOwnSharedDesign(token: string, key: string | null): Promise<boolean> {
  if (!isSharedDesignToken(token)) return false;
  const [own] = await verifiedOwnDesigns([{ token, key }]);
  if (!own) return false;
  if (own.picture_path) await removeDesign(own.id, own.picture_path, "customer");
  return true;
}

export async function removeSharedDesignAsStaff(id: string): Promise<boolean> {
  const { data, error } = await requireServiceClient()
    .from("shared_designs")
    .select("picture_path")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Shared design: ${error.message}`);
  if (!data?.picture_path) return false;
  await removeDesign(id, data.picture_path, "staff");
  return true;
}

export async function countSharedDesign(token: string, event: SharedDesignEvent) {
  const { error } = await requireServiceClient().rpc("count_shared_design", { p_token: token, p_event: event });
  if (error) throw new Error(`Shared design count: ${error.message}`);
}

export async function markSharedDesignOpened(id: string) {
  const { error } = await requireServiceClient()
    .from("shared_designs")
    .update({ opened_at: new Date().toISOString() })
    .eq("id", id)
    .is("opened_at", null);
  if (error) await captureServerError(new Error(error.message), "shared_designs", { step: "opened" });
}

function readOwnLinks(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, OWN_LINKS_MAX).flatMap((link: { token?: unknown; key?: unknown } | null) =>
    isSharedDesignToken(link?.token) ? [{ token: link.token, key: link.key }] : []
  );
}

export async function noteSharedDesignsOnOrder(orderId: string, source: unknown, ownLinks: unknown) {
  try {
    const own = await verifiedOwnDesigns(readOwnLinks(ownLinks));
    const db = requireServiceClient();
    if (own.length > 0) {
      const { error } = await db.rpc("link_shared_designs", { p_order_id: orderId, p_ids: own.map(({ id }) => id) });
      if (error) throw new Error(`Shared design order: ${error.message}`);
    }
    if (!isSharedDesignToken(source) || own.some(({ token }) => token === source)) return;
    const { data, error } = await db.from("shared_designs").select("id").eq("token", source).maybeSingle();
    if (error) throw new Error(`Shared design source: ${error.message}`);
    if (!data) return;
    const { error: orderError } = await db.from("orders").update({ shared_design_id: data.id }).eq("id", orderId);
    if (orderError) throw new Error(`Shared design source: ${orderError.message}`);
  } catch (error) {
    await captureServerError(error, "shared_designs", { step: "checkout", orderId }).catch(() => undefined);
  }
}

export async function sweepSharedDesigns() {
  const db = requireServiceClient();
  const { error } = await db.rpc("clean_shared_designs");
  if (error) throw new Error(`Shared design cleanup: ${error.message}`);
  const orphans = await db.rpc("orphaned_shared_pictures");
  if (orphans.error) throw new Error(`Shared picture cleanup: ${orphans.error.message}`);
  const paths = orphans.data;
  if (paths.length > 0) {
    const removed = await bucket().remove(paths);
    if (removed.error) throw new Error(`Shared picture cleanup: ${removed.error.message}`);
  }
  return { picturesDeleted: paths.length };
}

export async function listSharedDesigns(token: string | null, limit: number, offset: number) {
  const db = requireServiceClient();
  const [list, totals, count] = await Promise.all([
    db.rpc("list_shared_designs", { p_token: token, p_limit: limit, p_offset: offset }),
    db.rpc("shared_design_totals"),
    db.from("shared_designs").select("id", { count: "exact", head: true }),
  ]);
  const error = list.error ?? totals.error ?? count.error;
  if (error) throw new Error(`Shared designs: ${error.message}`);
  return { rows: list.data ?? [], totals: totals.data![0], total: token ? list.data!.length : count.count ?? 0 };
}

export type SharedDesignSummary = Awaited<ReturnType<typeof listSharedDesigns>>["rows"][number];

export async function getSharedDesignsByCustomer(customerId: string, orderIds: string[]) {
  const linked = orderIds.length > 0 ? `,and(customer_id.is.null,order_id.in.(${orderIds.join(",")}))` : "";
  const { data, error } = await requireServiceClient()
    .from("shared_designs")
    .select("token,created_at,removed_at,shares,visits,make_yours")
    .or(`customer_id.eq.${customerId}${linked}`);
  return { data, error: error?.message ?? null };
}
