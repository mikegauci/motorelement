import { etsyShopFetch } from "@/lib/etsy/client";
import { printifyFetch } from "@/lib/printify/client";
import { requireServiceClient } from "@/lib/supabase/storage";

const PRINTIFY_ETSY_SHOP_ID = process.env.PRINTIFY_ETSY_SHOP_ID || "2700959";
const PRINTIFY_PAGES = 2;
const PRINTIFY_PAGE_SIZE = 50;

type EtsyVariation = { formatted_name?: string | null; formatted_value?: string | null };

type EtsyTransaction = {
  transaction_id: number;
  title?: string | null;
  quantity?: number | null;
  variations?: EtsyVariation[] | null;
};

type EtsyReceipt = {
  receipt_id: number;
  name?: string | null;
  first_line?: string | null;
  second_line?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
  country_iso?: string | null;
  buyer_email?: string | null;
  message_from_buyer?: string | null;
  create_timestamp?: number | null;
  transactions?: EtsyTransaction[] | null;
};

export interface EtsyOrderItem {
  title: string;
  quantity: number;
  variations: Array<{ name: string; value: string }>;
  personalization: string | null;
}

export interface EtsyOrder {
  receiptId: string;
  createdAt: string | null;
  email: string;
  buyerMessage: string;
  shipping: {
    name: string;
    line1: string;
    line2: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  };
  items: EtsyOrderItem[];
  studioOrderId: string | null;
}

const PERSONALIZATION_PATTERN = /personali[sz]ation/i;

function clean(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function toItem(transaction: EtsyTransaction): EtsyOrderItem {
  const variations = (transaction.variations ?? [])
    .map((v) => ({ name: clean(v.formatted_name), value: clean(v.formatted_value) }))
    .filter((v) => v.name && v.value);
  const personalization = variations.find((v) => PERSONALIZATION_PATTERN.test(v.name))?.value ?? null;
  return {
    title: clean(transaction.title),
    quantity: Math.max(1, Number(transaction.quantity) || 1),
    variations: variations.filter((v) => !PERSONALIZATION_PATTERN.test(v.name)),
    personalization,
  };
}

function toOrder(receipt: EtsyReceipt): Omit<EtsyOrder, "studioOrderId"> {
  return {
    receiptId: String(receipt.receipt_id),
    createdAt: receipt.create_timestamp ? new Date(receipt.create_timestamp * 1000).toISOString() : null,
    email: clean(receipt.buyer_email),
    buyerMessage: clean(receipt.message_from_buyer),
    shipping: {
      name: clean(receipt.name),
      line1: clean(receipt.first_line),
      line2: clean(receipt.second_line),
      city: clean(receipt.city),
      state: clean(receipt.state),
      postalCode: clean(receipt.zip),
      country: clean(receipt.country_iso).toUpperCase(),
    },
    items: (receipt.transactions ?? []).map(toItem),
  };
}

async function printifyLinkedReceiptIds(): Promise<Set<string>> {
  const pages = await Promise.all(
    Array.from({ length: PRINTIFY_PAGES }, (_, index) =>
      printifyFetch<{ data?: Array<{ status?: string; metadata?: { shop_order_id?: string | number } }> }>(
        `/shops/${PRINTIFY_ETSY_SHOP_ID}/orders.json?limit=${PRINTIFY_PAGE_SIZE}&page=${index + 1}`
      ).catch(() => ({ data: [] }))
    )
  );
  const ids = new Set<string>();
  for (const page of pages) {
    for (const order of page.data ?? []) {
      const id = order.metadata?.shop_order_id;
      if (order.status === "canceled") continue;
      if (id !== undefined && id !== null) ids.add(String(id));
    }
  }
  return ids;
}

async function studioOrdersFor(receiptIds: string[]): Promise<Map<string, string>> {
  if (receiptIds.length === 0) return new Map();
  const { data, error } = await requireServiceClient()
    .from("orders")
    .select("id, external_order_id")
    .in("external_order_id", receiptIds)
    .neq("status", "cancelled");
  if (error) throw new Error(error.message);
  return new Map(
    (data ?? []).map((row: { id: string; external_order_id: string }) => [row.external_order_id, row.id])
  );
}

export async function listOpenEtsyOrders(): Promise<EtsyOrder[]> {
  const [receipts, linked] = await Promise.all([
    etsyShopFetch<{ results?: EtsyReceipt[] }>(
      "/receipts?was_paid=true&was_shipped=false&was_canceled=false&sort_on=created&sort_order=desc&limit=50"
    ),
    printifyLinkedReceiptIds(),
  ]);
  const orders = (receipts.results ?? [])
    .map(toOrder)
    .filter((order) => !linked.has(order.receiptId));
  const studio = await studioOrdersFor(orders.map((order) => order.receiptId));
  return orders.map((order) => ({ ...order, studioOrderId: studio.get(order.receiptId) ?? null }));
}
