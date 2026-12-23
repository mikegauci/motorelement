import { requireServiceClient } from "@/lib/supabase/storage";
import type { QueryResult } from "./types";

interface ContactReply {
  id: string;
  messageId: string;
  body: string;
  sentBy: string;
  status: "sending" | "sent" | "failed";
  error: string | null;
  createdAt: string;
}

export interface SavedReply {
  id: string;
  title: string;
  body: string;
}

export async function listContactReplies(messageIds: string[]): Promise<QueryResult<ContactReply[]>> {
  if (messageIds.length === 0) return { data: [], error: null };
  const { data, error } = await requireServiceClient()
    .from("contact_replies")
    .select("*")
    .in("message_id", messageIds)
    .order("created_at");
  if (error) return { data: null, error: error.message };
  return {
    data: data.map((row) => ({
      id: row.id,
      messageId: row.message_id,
      body: row.body,
      sentBy: row.sent_by,
      status: row.status,
      error: row.error,
      createdAt: row.created_at,
    })),
    error: null,
  };
}

export async function createContactReply(input: { messageId: string; body: string; sentBy: string }) {
  const { data, error } = await requireServiceClient()
    .from("contact_replies")
    .insert({ message_id: input.messageId, body: input.body, sent_by: input.sentBy })
    .select("id")
    .single();
  return { id: (data?.id as string | undefined) ?? null, error: error?.message ?? null };
}

export async function finishContactReply(id: string, failure: string | null) {
  const { error } = await requireServiceClient()
    .from("contact_replies")
    .update({ status: failure ? "failed" : "sent", error: failure?.slice(0, 1000) ?? null })
    .eq("id", id);
  if (error) console.error("[contact-reply] status not saved", id, error.message);
}

export async function listSavedReplies(): Promise<QueryResult<SavedReply[]>> {
  const { data, error } = await requireServiceClient()
    .from("saved_replies")
    .select("id, title, body")
    .order("title");
  return error ? { data: null, error: error.message } : { data, error: null };
}

export async function saveSavedReply(input: { id?: string; title: string; body: string }) {
  const table = requireServiceClient().from("saved_replies");
  const values = { title: input.title, body: input.body };
  const { error } = input.id ? await table.update(values).eq("id", input.id) : await table.insert(values);
  return { error: error?.message ?? null };
}

export async function deleteSavedReply(id: string) {
  const { error } = await requireServiceClient().from("saved_replies").delete().eq("id", id);
  return { error: error?.message ?? null };
}
