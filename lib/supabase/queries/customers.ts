import { createClient } from "@/lib/supabase/server";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Customer } from "@/types/customer";
import type { QueryResult } from "./types";
import { orIlike, type ListParams, type ListResult } from "@/lib/admin/list";

function toCustomer(row: {
  id: string;
  email: string;
  name: string;
  created_at: string;
}): Customer {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.created_at,
  };
}

export const CUSTOMER_SORTABLE = ["created_at", "name", "email"] as const;

export async function listCustomers(
  params: ListParams
): Promise<QueryResult<ListResult<Customer>>> {
  const supabase = await createClient();
  let query = supabase.from("customers").select("*", { count: "exact" });

  const search = params.q ? orIlike(["name", "email"], params.q) : null;
  if (search) query = query.or(search);

  const { data, error, count } = await query
    .order(params.sort.column, { ascending: params.sort.ascending })
    .order("id")
    .range(params.from, params.to);

  if (error) {
    return { data: null, error: error.message };
  }

  return {
    data: { rows: data.map(toCustomer), total: count ?? 0 },
    error: null,
  };
}

export async function updateCustomerName(
  id: string,
  name: string
): Promise<QueryResult<Customer>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .update({ name })
    .eq("id", id)
    .select("*")
    .maybeSingle();

  if (error) {
    return { data: null, error: error.message };
  }
  if (!data) {
    return { data: null, error: "Customer not found." };
  }

  return { data: toCustomer(data), error: null };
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
