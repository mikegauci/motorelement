import { unstable_cache } from "next/cache";
import { storefrontName } from "@/lib/shop/productNames";
import { requireServiceClient } from "@/lib/supabase/storage";

const RECENT_ORDERS_TAG = "conversion:recent-orders";

const CACHE_SECONDS = 600;
const FRESH_WEB_DAYS = 3;
const FALLBACK_DAYS = 30;
const MAX_TOASTS = 10;
const SHOWN_STATUSES = ["paid", "awaiting_artwork", "in_production", "shipped", "delivered"];
const BLOCKED_NAMES = new Set(["test", "tester", "testing", "demo", "admin"]);
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export interface RecentOrderToast {
  key: string;
  firstName: string | null;
  place: string;
  product: string;
  orderedAt: string;
}

interface OrderRow {
  channel: string;
  paid_at: string | null;
  shipping_address: unknown;
  order_items: { products: { name: string } | { name: string }[] | null }[];
}

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });

function titleCase(value: string) {
  return value
    .toLowerCase()
    .replace(/(^|[\s'-])([a-z\u00e0-\u00f6\u00f8-\u00ff])/g, (_match, separator: string, letter: string) => separator + letter.toUpperCase());
}

function addressField(address: unknown, field: string) {
  if (!address || typeof address !== "object") return "";
  const value = (address as Record<string, unknown>)[field];
  return typeof value === "string" ? value.trim() : "";
}

function firstNameFrom(fullName: string): string | null | false {
  const first = fullName.split(/\s+/)[0] ?? "";
  if (BLOCKED_NAMES.has(first.toLowerCase())) return false;
  if (!/^[A-Za-z\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u00ff][A-Za-z\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u00ff'-]{1,19}$/.test(first)) return null;
  return titleCase(first);
}

function countryName(code: string) {
  if (!/^[A-Za-z]{2}$/.test(code)) return "";
  try {
    return countryNames.of(code.toUpperCase()) ?? "";
  } catch {
    return "";
  }
}

function placeFrom(address: unknown) {
  const city = addressField(address, "city");
  if (city && city.length <= 40 && !/\d/.test(city)) return titleCase(city);
  return countryName(addressField(address, "country"));
}

function productName(row: OrderRow) {
  for (const item of row.order_items ?? []) {
    const product = Array.isArray(item.products) ? item.products[0] : item.products;
    const name = product?.name?.replace(/\s*\([^)]*\)\s*$/, "").trim();
    if (name) return storefrontName(name);
  }
  return "";
}

function hourBucket(iso: string) {
  return new Date(Math.floor(Date.parse(iso) / HOUR_MS) * HOUR_MS).toISOString();
}

function toToast(row: OrderRow, index: number): RecentOrderToast | null {
  if (!row.paid_at) return null;
  const firstName = firstNameFrom(addressField(row.shipping_address, "name"));
  if (firstName === false) return null;
  const place = placeFrom(row.shipping_address);
  const product = productName(row);
  if (!place || !product) return null;
  return { key: `o${index}`, firstName, place, product, orderedAt: hourBucket(row.paid_at) };
}

async function fetchRecentOrderToasts(): Promise<RecentOrderToast[]> {
  const since = new Date(Date.now() - FALLBACK_DAYS * DAY_MS).toISOString();
  const { data, error } = await requireServiceClient()
    .from("orders")
    .select("channel, paid_at, shipping_address, order_items(products(name))")
    .in("channel", ["web", "etsy"])
    .in("status", SHOWN_STATUSES)
    .eq("amount_refunded", 0)
    .gte("paid_at", since)
    .order("paid_at", { ascending: false })
    .limit(40);
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as unknown as OrderRow[];
  const freshSince = Date.now() - FRESH_WEB_DAYS * DAY_MS;
  const freshWeb = rows.filter(
    (row) => row.channel === "web" && row.paid_at && Date.parse(row.paid_at) >= freshSince
  );
  const source = freshWeb.length > 0 ? freshWeb : rows;
  return source
    .map(toToast)
    .filter((toast): toast is RecentOrderToast => toast !== null)
    .slice(0, MAX_TOASTS);
}

export async function getRecentOrderToasts(): Promise<RecentOrderToast[]> {
  try {
    return await unstable_cache(fetchRecentOrderToasts, ["recent-order-toasts"], {
      tags: [RECENT_ORDERS_TAG],
      revalidate: CACHE_SECONDS,
    })();
  } catch (error) {
    console.error("[conversion] recent orders failed", error);
    return [];
  }
}
