import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { getSessionUser } from "@/lib/auth/admin";
import { captureServerError } from "@/lib/observability/server";
import { normalizeEmail } from "@/lib/marketing/suppression";
import { getProductBySlug } from "@/lib/supabase/queries/products";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Database } from "@/types/supabase";
import {
  isSharedDesignToken,
  OWN_LINKS_MAX,
  type SharedDesignEvent,
  type SharedDesignSource,
  type SharedTheme,
} from "./path";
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
  customerId: string | null;
  orderId: string | null;
}

const bucket = () => requireServiceClient().storage.from(BUCKET);
const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");
const newToken = () =>
  Array.from({ length: TOKEN_LENGTH }, () => TOKEN_CHARACTERS[randomInt(TOKEN_CHARACTERS.length)]).join("");

function sameKey(key: unknown, hash: string) {
  return typeof key === "string" && timingSafeEqual(Buffer.from(hashKey(key)), Buffer.from(hash));
}

async function customerIdFor(email: string) {
  const { data } = await requireServiceClient()
    .from("customers")
    .select("id")
    .eq("email", normalizeEmail(email))
    .maybeSingle();
  return data?.id ?? null;
}

export async function signedInEmail() {
  const user = await getSessionUser().catch(() => null);
  return user?.email ?? null;
}

async function signedInCustomerId() {
  const email = await signedInEmail();
  return email ? customerIdFor(email) : null;
}

export async function createSharedDesign(artwork: Buffer, productSlug: string) {
  const { data: product } = await getProductBySlug(productSlug);
  if (!product) throw new UnknownProductError("Unknown product.");
  const [{ picture, theme }, customerId] = await Promise.all([renderSharePicture(artwork), signedInCustomerId()]);

  return storeSharedDesign(picture, { theme, product_id: product.id, customer_id: customerId, source: "product" });
}

async function uploadPicture(picture: Buffer) {
  const path = `${randomUUID()}.jpg`;
  const { error } = await bucket().upload(path, picture, { contentType: "image/jpeg" });
  if (error) throw new Error(`Shared picture upload: ${error.message}`);
  return path;
}

export async function replaceSharedPicture(
  { id, picturePath }: { id: string; picturePath: string },
  picture: Buffer,
  theme: SharedTheme
): Promise<boolean> {
  const path = await uploadPicture(picture);
  const { data, error } = await requireServiceClient()
    .from("shared_designs")
    .update({ picture_path: path, theme })
    .eq("id", id)
    .eq("picture_path", picturePath)
    .is("removed_at", null)
    .select("id");
  const replaced = !error && data.length > 0;
  await deletePicture(replaced ? picturePath : path, "replace_picture");
  if (error) throw new Error(`Shared design color: ${error.message}`);
  return replaced;
}

export async function recolorOwnSharedDesign(token: string, key: string | null, artwork: Buffer, theme: SharedTheme) {
  if (!isSharedDesignToken(token)) return false;
  const [own] = await verifiedOwnDesigns([{ token, key }]);
  if (!own?.picture_path) return false;
  const { picture } = await renderSharePicture(artwork, { theme });
  return replaceSharedPicture({ id: own.id, picturePath: own.picture_path }, picture, theme);
}

export async function storeSharedDesign(
  picture: Buffer,
  details: {
    theme: SharedTheme;
    product_id: string;
    customer_id: string | null;
    source: SharedDesignSource;
    order_id?: string;
    order_item_id?: string;
  }
) {
  const path = await uploadPicture(picture);
  const token = newToken();
  const key = randomBytes(24).toString("base64url");
  const { error } = await requireServiceClient().from("shared_designs").insert({
    token,
    remove_key_hash: hashKey(key),
    picture_path: path,
    ...details,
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
    .select("id,token,product_id,picture_path,theme,customer_id,order_id")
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
    customerId: data.customer_id,
    orderId: data.order_id,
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
  await deletePicture(picturePath, "remove_picture");
}

async function deletePicture(path: string, step: string) {
  const { error } = await bucket().remove([path]);
  if (error) await captureServerError(new Error(error.message), "shared_designs", { step });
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

export async function accountSharedDesigns(email: string) {
  const db = requireServiceClient();
  const [customerId, orders] = await Promise.all([
    customerIdFor(email),
    db.from("orders").select("id").eq("customer_email", normalizeEmail(email)).not("paid_at", "is", null),
  ]);
  if (orders.error) throw new Error(`Shared design orders: ${orders.error.message}`);
  const owners = [
    ...(customerId ? [`customer_id.eq.${customerId}`] : []),
    ...(orders.data.length > 0 ? [`and(customer_id.is.null,order_id.in.(${orders.data.map(({ id }) => id).join(",")}))`] : []),
  ];
  if (owners.length === 0) return [];
  const { data, error } = await db
    .from("shared_designs")
    .select("id,token,product_id,picture_path,created_at")
    .is("removed_at", null)
    .or(owners.join(","))
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Account shared designs: ${error.message}`);
  return data;
}

export async function removeAccountSharedDesign(token: string): Promise<boolean> {
  const email = isSharedDesignToken(token) ? await signedInEmail() : null;
  if (!email) return false;
  const own = (await accountSharedDesigns(email)).find((design) => design.token === token);
  if (!own?.picture_path) return false;
  await removeDesign(own.id, own.picture_path, "customer");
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
  const [list, totals, count, sources] = await Promise.all([
    db.rpc("list_shared_designs", { p_token: token, p_limit: limit, p_offset: offset }),
    db.rpc("shared_design_totals"),
    db.from("shared_designs").select("id", { count: "exact", head: true }),
    db.rpc("shared_design_sources"),
  ]);
  const error = list.error ?? totals.error ?? count.error ?? sources.error;
  if (error) throw new Error(`Shared designs: ${error.message}`);
  return {
    rows: list.data ?? [],
    totals: totals.data![0],
    total: token ? list.data!.length : count.count ?? 0,
    sources: (sources.data ?? []) as SharedDesignSources,
  };
}

type SharedDesignSources = Database["public"]["Functions"]["shared_design_sources"]["Returns"];
export type SharedDesignSummary = Awaited<ReturnType<typeof listSharedDesigns>>["rows"][number];

export async function getSharedDesignsByCustomer(customerId: string, orderIds: string[]) {
  const linked = orderIds.length > 0 ? `,and(customer_id.is.null,order_id.in.(${orderIds.join(",")}))` : "";
  const { data, error } = await requireServiceClient()
    .from("shared_designs")
    .select("token,created_at,removed_at,shares,visits,make_yours")
    .or(`customer_id.eq.${customerId}${linked}`);
  return { data, error: error?.message ?? null };
}
