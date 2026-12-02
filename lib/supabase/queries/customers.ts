import { createClient } from "@/lib/supabase/server";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Customer } from "@/types/customer";
import type { QueryResult } from "./types";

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

export async function getAllCustomers(): Promise<QueryResult<Customer[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data.map(toCustomer), error: null };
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
