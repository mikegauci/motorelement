import { createClient } from "@/lib/supabase/server";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Database } from "@/types/supabase";
import type {
  CustomerEvent,
  CustomerSummary,
  MarketingConsentSource,
} from "@/types/customer";
import type { QueryResult } from "./types";
import { orIlike, type ListParams, type ListResult } from "@/lib/admin/list";

type SummaryRow = Database["public"]["Views"]["customer_summaries"]["Row"];

function toCustomerSummary(row: SummaryRow): CustomerSummary {
  return {
    id: row.id ?? "",
    email: row.email ?? "",
    name: row.name ?? "",
    createdAt: row.created_at ?? "",
    tags: row.tags ?? [],
    marketingConsent: row.marketing_consent ?? false,
    marketingConsentAt: row.marketing_consent_at,
    marketingConsentSource: row.marketing_consent_source as MarketingConsentSource | null,
    anonymisedAt: row.anonymised_at,
    orderCount: row.order_count ?? 0,
    grossCents: row.gross_cents ?? 0,
    refundedCents: row.refunded_cents ?? 0,
    ltvCents: row.ltv_cents ?? 0,
    firstOrderAt: row.first_order_at,
    lastOrderAt: row.last_order_at,
    channels: row.channels ?? [],
  };
}

export const CUSTOMER_SORTABLE = [
  "created_at",
  "name",
  "email",
  "ltv_cents",
  "order_count",
  "last_order_at",
] as const;

export const CUSTOMER_CHANNELS = ["web", "etsy", "manual"] as const;
export const CUSTOMER_CONSENT_FILTERS = ["yes", "no"] as const;

type CustomerFilterKey = "channel" | "consent" | "tag";

const MAX_TAGS = 20;
const MAX_TAG_LENGTH = 32;

export function normaliseTags(tags: string[]): string[] {
  const cleaned = tags
    .map((tag) =>
      tag
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9 -]/g, "")
        .replace(/\s+/g, " ")
        .slice(0, MAX_TAG_LENGTH)
        .trim()
    )
    .filter(Boolean);
  return Array.from(new Set(cleaned)).slice(0, MAX_TAGS);
}

function summaryQuery(
  supabase: Awaited<ReturnType<typeof createClient>>,
  params: ListParams<CustomerFilterKey>,
  count: boolean
) {
  let query = supabase
    .from("customer_summaries")
    .select("*", count ? { count: "exact" } : undefined);

  const search = params.q ? orIlike(["name", "email"], params.q) : null;
  if (search) query = query.or(search);
  if (params.filters.channel) query = query.contains("channels", [params.filters.channel]);
  if (params.filters.consent) query = query.eq("marketing_consent", params.filters.consent === "yes");
  if (params.filters.tag) query = query.contains("tags", [params.filters.tag]);

  return query
    .order(params.sort.column, {
      ascending: params.sort.ascending,
      nullsFirst: false,
    })
    .order("id");
}

export async function listCustomers(
  params: ListParams<CustomerFilterKey>
): Promise<QueryResult<ListResult<CustomerSummary>>> {
  const supabase = await createClient();
  const { data, error, count } = await summaryQuery(supabase, params, true).range(
    params.from,
    params.to
  );

  if (error) {
    return { data: null, error: error.message };
  }

  return {
    data: { rows: data.map(toCustomerSummary), total: count ?? 0 },
    error: null,
  };
}

const EXPORT_BATCH = 1000;
const EXPORT_LIMIT = 50000;

export async function listCustomersForExport(
  params: ListParams<CustomerFilterKey>
): Promise<QueryResult<CustomerSummary[]>> {
  const supabase = await createClient();
  const rows: CustomerSummary[] = [];
  for (let from = 0; from < EXPORT_LIMIT; from += EXPORT_BATCH) {
    const { data, error } = await summaryQuery(supabase, params, false).range(
      from,
      from + EXPORT_BATCH - 1
    );
    if (error) return { data: null, error: error.message };
    rows.push(...data.map(toCustomerSummary));
    if (data.length < EXPORT_BATCH) break;
  }
  return { data: rows, error: null };
}

export async function getCustomerSummary(
  id: string
): Promise<QueryResult<CustomerSummary>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_summaries")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data ? toCustomerSummary(data) : null, error: null };
}

export async function getCustomerIdByEmail(email: string): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("customers")
    .select("id")
    .eq("email", email.trim().toLowerCase())
    .maybeSingle();
  return data?.id ?? null;
}

export async function getCustomerTagCounts(): Promise<
  QueryResult<{ tag: string; customers: number }[]>
> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_tag_counts")
    .select("tag, customers")
    .order("customers", { ascending: false })
    .order("tag");

  if (error) {
    return { data: null, error: error.message };
  }

  return {
    data: data
      .filter((row) => row.tag)
      .map((row) => ({ tag: row.tag ?? "", customers: row.customers ?? 0 })),
    error: null,
  };
}

export async function getCustomerEvents(
  customerId: string
): Promise<QueryResult<CustomerEvent[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_events")
    .select("id, customer_id, type, message, data, created_at")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
    .order("id");

  if (error) {
    return { data: null, error: error.message };
  }

  return {
    data: data.map((row) => ({
      id: row.id,
      customerId: row.customer_id,
      type: row.type,
      message: row.message,
      data:
        row.data && typeof row.data === "object" && !Array.isArray(row.data)
          ? (row.data as Record<string, unknown>)
          : {},
      createdAt: row.created_at,
    })),
    error: null,
  };
}

export async function addCustomerEvent(event: {
  customerId: string;
  type: string;
  message?: string | null;
  data?: Record<string, unknown>;
}): Promise<{ error: string | null }> {
  const supabase = requireServiceClient();
  const { error } = await supabase.from("customer_events").insert({
    customer_id: event.customerId,
    type: event.type,
    message: event.message ?? null,
    data: event.data ?? {},
  });
  if (error) console.error("[customer-events] insert failed", event.type, error.message);
  return { error: error?.message ?? null };
}

export async function updateCustomerName(
  id: string,
  name: string
): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .update({ name })
    .eq("id", id)
    .is("anonymised_at", null)
    .select("id")
    .maybeSingle();

  if (error) return { error: error.message };
  if (!data) return { error: "Customer not found." };
  return { error: null };
}

export async function updateCustomerTags(
  id: string,
  tags: string[]
): Promise<QueryResult<{ before: string[]; after: string[] }>> {
  const supabase = await createClient();
  const { data: current, error: readError } = await supabase
    .from("customers")
    .select("tags")
    .eq("id", id)
    .is("anonymised_at", null)
    .maybeSingle();

  if (readError) return { data: null, error: readError.message };
  if (!current) return { data: null, error: "Customer not found." };

  const { error } = await supabase.from("customers").update({ tags }).eq("id", id);
  if (error) return { data: null, error: error.message };

  return { data: { before: current.tags, after: tags }, error: null };
}

export async function setMarketingConsent(
  id: string,
  consent: boolean,
  source: MarketingConsentSource
): Promise<QueryResult<{ changed: boolean }>> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase
    .from("customers")
    .update({
      marketing_consent: consent,
      marketing_consent_at: new Date().toISOString(),
      marketing_consent_source: source,
    })
    .eq("id", id)
    .eq("marketing_consent", !consent)
    .is("anonymised_at", null)
    .select("id");

  if (error) return { data: null, error: error.message };
  return { data: { changed: (data?.length ?? 0) > 0 }, error: null };
}

export async function anonymiseCustomer(
  id: string,
  adminEmail: string
): Promise<{ error: string | null }> {
  const supabase = requireServiceClient();
  const { error } = await supabase.rpc("anonymise_customer", {
    p_customer_id: id,
    p_admin: adminEmail,
  });
  return { error: error?.message ?? null };
}

export async function upsertCustomerByEmail(customer: {
  email: string;
  name: string | null;
}): Promise<QueryResult<{ id: string }>> {
  const supabase = requireServiceClient();
  const email = customer.email.trim().toLowerCase();
  const name = customer.name?.trim() ?? "";

  const { data: existing, error: selectError } = await supabase
    .from("customers")
    .select("id, name")
    .eq("email", email)
    .maybeSingle();

  if (selectError) {
    return { data: null, error: selectError.message };
  }

  if (existing) {
    if (!existing.name && name) {
      await supabase.from("customers").update({ name }).eq("id", existing.id);
    }
    return { data: { id: existing.id }, error: null };
  }

  const { data, error } = await supabase
    .from("customers")
    .upsert({ email, name }, { onConflict: "email", ignoreDuplicates: false })
    .select("id")
    .single();

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: { id: data.id }, error: null };
}
