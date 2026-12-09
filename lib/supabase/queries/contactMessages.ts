import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/supabase";
import type { ContactMessage, ContactMessageStatus } from "@/types/customer";
import type { QueryResult } from "./types";
import { orIlike, type ListParams, type ListResult } from "@/lib/admin/list";

type ContactMessageRow = Database["public"]["Tables"]["contact_messages"]["Row"];

export const CONTACT_MESSAGE_STATUSES = ["new", "read", "replied", "archived"] as const;
export const CONTACT_MESSAGE_OPEN_FILTER = "open";
export const CONTACT_MESSAGE_SORTABLE = ["created_at", "name", "email"] as const;

function toContactMessage(row: ContactMessageRow): ContactMessage {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    orderNumber: row.order_number,
    subject: row.subject,
    message: row.message,
    status: row.status as ContactMessageStatus,
    emailStatus: row.email_status,
    statusChangedAt: row.status_changed_at,
    statusChangedBy: row.status_changed_by,
    createdAt: row.created_at,
  };
}

export async function listContactMessages(
  params: ListParams<"status">
): Promise<QueryResult<ListResult<ContactMessage>>> {
  const supabase = await createClient();
  let query = supabase.from("contact_messages").select("*", { count: "exact" });

  const status = params.filters.status;
  if (status === CONTACT_MESSAGE_OPEN_FILTER) query = query.in("status", ["new", "read"]);
  else if (status) query = query.eq("status", status);

  const search = params.q
    ? orIlike(["name", "email", "subject", "order_number", "message"], params.q)
    : null;
  if (search) query = query.or(search);

  const { data, error, count } = await query
    .order(params.sort.column, { ascending: params.sort.ascending })
    .order("id")
    .range(params.from, params.to);

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: { rows: data.map(toContactMessage), total: count ?? 0 }, error: null };
}

export async function getContactMessage(id: string): Promise<QueryResult<ContactMessage>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contact_messages")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data ? toContactMessage(data) : null, error: null };
}

export async function getContactMessagesByEmail(
  email: string
): Promise<QueryResult<ContactMessage[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contact_messages")
    .select("*")
    .ilike("email", email.replace(/[\\%_]/g, (char) => `\\${char}`))
    .order("created_at", { ascending: false });

  if (error) {
    return { data: null, error: error.message };
  }

  return { data: data.map(toContactMessage), error: null };
}

export async function countNewContactMessages(): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("contact_messages")
    .select("id", { count: "exact", head: true })
    .eq("status", "new");
  return count ?? 0;
}

export async function setContactMessageStatus(
  id: string,
  status: ContactMessageStatus,
  changedBy: string,
  onlyFrom?: ContactMessageStatus[]
): Promise<{ updated: boolean; error: string | null }> {
  const supabase = await createClient();
  let query = supabase
    .from("contact_messages")
    .update({
      status,
      status_changed_at: new Date().toISOString(),
      status_changed_by: changedBy,
    })
    .eq("id", id);
  if (onlyFrom) query = query.in("status", onlyFrom);

  const { data, error } = await query.select("id");
  return { updated: (data?.length ?? 0) > 0, error: error?.message ?? null };
}
