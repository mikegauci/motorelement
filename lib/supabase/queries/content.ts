import { createClient } from "@/lib/supabase/server";
import { DEFAULT_CONTENT } from "@/lib/content/defaults";
import { SITE_CONTENT_BUCKET } from "@/lib/content/images";
import { CONTENT_SCHEMAS, type ContentData, type ContentKey } from "@/lib/content/schemas";
import type { Json } from "@/types/supabase";
import type { QueryResult } from "./types";

interface AdminContent<K extends ContentKey> {
  data: ContentData<K>;
  updatedAt: string | null;
}

export interface AdminFaqItem {
  id: string;
  groupId: string;
  question: string;
  answer: string;
  position: number;
  homePosition: number | null;
  published: boolean;
}

export interface AdminFaqGroup {
  id: string;
  slug: string;
  title: string;
  position: number;
  items: AdminFaqItem[];
}

export interface AdminReview {
  id: string;
  authorName: string;
  rating: number;
  body: string;
  dateLabel: string;
  verified: boolean;
  published: boolean;
  position: number;
}

export async function getAdminContent<K extends ContentKey>(key: K): Promise<QueryResult<AdminContent<K>>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("site_content")
    .select("data, updated_at")
    .eq("key", key)
    .maybeSingle();
  if (error) return { data: null, error: error.message };
  const parsed = CONTENT_SCHEMAS[key].safeParse(data?.data);
  return {
    data: {
      data: (parsed.success ? parsed.data : DEFAULT_CONTENT[key]) as ContentData<K>,
      updatedAt: data?.updated_at ?? null,
    },
    error: null,
  };
}

export async function getAdminContentUpdatedAt(): Promise<QueryResult<Record<string, string>>> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("site_content").select("key, updated_at");
  if (error) return { data: null, error: error.message };
  return { data: Object.fromEntries((data ?? []).map((row) => [row.key, row.updated_at])), error: null };
}

export async function saveContent<K extends ContentKey>(
  key: K,
  value: ContentData<K>,
  userId: string
): Promise<QueryResult<ContentData<K> | null>> {
  const supabase = await createClient();
  const { data: previous } = await supabase.from("site_content").select("data").eq("key", key).maybeSingle();
  const { error } = await supabase.from("site_content").upsert({
    key,
    data: value as unknown as Json,
    updated_at: new Date().toISOString(),
    updated_by: userId,
  });
  if (error) return { data: null, error: error.message };
  const parsedPrevious = CONTENT_SCHEMAS[key].safeParse(previous?.data);
  return { data: parsedPrevious.success ? (parsedPrevious.data as ContentData<K>) : null, error: null };
}

export async function removeSiteContentObjects(paths: string[]) {
  if (paths.length === 0) return;
  const supabase = await createClient();
  const { error } = await supabase.storage.from(SITE_CONTENT_BUCKET).remove(paths);
  if (error) console.error("[content] failed to remove replaced images", error.message);
}

export async function getAdminFaqGroups(): Promise<QueryResult<AdminFaqGroup[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("faq_groups")
    .select("id, slug, title, position, faq_items(id, group_id, question, answer, position, home_position, published)")
    .order("position");
  if (error) return { data: null, error: error.message };
  return {
    data: (data ?? []).map((group) => ({
      id: group.id,
      slug: group.slug,
      title: group.title,
      position: group.position,
      items: [...group.faq_items]
        .sort((a, b) => a.position - b.position)
        .map((item) => ({
          id: item.id,
          groupId: item.group_id,
          question: item.question,
          answer: item.answer,
          position: item.position,
          homePosition: item.home_position,
          published: item.published,
        })),
    })),
    error: null,
  };
}

async function setPositions(
  table: "faq_groups" | "faq_items" | "reviews",
  column: "position" | "home_position",
  orderedIds: string[]
): Promise<QueryResult<number>> {
  const supabase = await createClient();
  const results = await Promise.all(
    orderedIds.map((id, index) =>
      table === "faq_items"
        ? supabase.from("faq_items").update({ [column]: index }).eq("id", id)
        : supabase.from(table).update({ position: index }).eq("id", id)
    )
  );
  const failed = results.find((result) => result.error);
  if (failed?.error) return { data: null, error: failed.error.message };
  return { data: orderedIds.length, error: null };
}

export function reorderFaqGroups(orderedIds: string[]) {
  return setPositions("faq_groups", "position", orderedIds);
}

export function reorderFaqItems(orderedIds: string[]) {
  return setPositions("faq_items", "position", orderedIds);
}

export function reorderHomeFaqs(orderedIds: string[]) {
  return setPositions("faq_items", "home_position", orderedIds);
}

export function reorderReviews(orderedIds: string[]) {
  return setPositions("reviews", "position", orderedIds);
}

export async function createFaqGroup(slug: string, title: string): Promise<QueryResult<string>> {
  const supabase = await createClient();
  const { count } = await supabase.from("faq_groups").select("id", { count: "exact", head: true });
  const { data, error } = await supabase
    .from("faq_groups")
    .insert({ slug, title, position: count ?? 0 })
    .select("id")
    .single();
  if (error) {
    return { data: null, error: error.code === "23505" ? "That anchor is already used by another group." : error.message };
  }
  return { data: data.id, error: null };
}

export async function updateFaqGroup(id: string, slug: string, title: string): Promise<QueryResult<string>> {
  const supabase = await createClient();
  const { error } = await supabase.from("faq_groups").update({ slug, title }).eq("id", id);
  if (error) {
    return { data: null, error: error.code === "23505" ? "That anchor is already used by another group." : error.message };
  }
  return { data: id, error: null };
}

export async function deleteFaqGroup(id: string): Promise<QueryResult<string>> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("faq_items")
    .select("id", { count: "exact", head: true })
    .eq("group_id", id);
  if (count) return { data: null, error: "Move or delete this group's questions first." };
  const { error } = await supabase.from("faq_groups").delete().eq("id", id);
  if (error) return { data: null, error: error.message };
  return { data: id, error: null };
}

export async function saveFaqItem(input: {
  id?: string;
  groupId: string;
  question: string;
  answer: string;
  published: boolean;
  showOnHome: boolean;
}): Promise<QueryResult<string>> {
  const supabase = await createClient();
  let current: { group_id: string; home_position: number | null } | null = null;
  if (input.id) {
    const { data, error } = await supabase
      .from("faq_items")
      .select("group_id, home_position")
      .eq("id", input.id)
      .maybeSingle();
    if (error) return { data: null, error: error.message };
    if (!data) return { data: null, error: "Question not found." };
    current = data;
  }

  let homePosition = current?.home_position ?? null;
  if (input.showOnHome && homePosition === null) {
    const { data } = await supabase
      .from("faq_items")
      .select("home_position")
      .not("home_position", "is", null)
      .order("home_position", { ascending: false })
      .limit(1);
    homePosition = (data?.[0]?.home_position ?? -1) + 1;
  }
  if (!input.showOnHome) homePosition = null;

  let position: number | undefined;
  if (!current || current.group_id !== input.groupId) {
    const { count } = await supabase
      .from("faq_items")
      .select("id", { count: "exact", head: true })
      .eq("group_id", input.groupId);
    position = count ?? 0;
  }

  const values = {
    group_id: input.groupId,
    question: input.question,
    answer: input.answer,
    published: input.published,
    home_position: homePosition,
    updated_at: new Date().toISOString(),
    ...(position === undefined ? {} : { position }),
  };

  const { data, error } = input.id
    ? await supabase.from("faq_items").update(values).eq("id", input.id).select("id").single()
    : await supabase.from("faq_items").insert(values).select("id").single();
  if (error) return { data: null, error: error.message };
  return { data: data.id, error: null };
}

export async function deleteFaqItem(id: string): Promise<QueryResult<string>> {
  const supabase = await createClient();
  const { error } = await supabase.from("faq_items").delete().eq("id", id);
  if (error) return { data: null, error: error.message };
  return { data: id, error: null };
}

export async function getAdminReviews(): Promise<QueryResult<AdminReview[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("reviews")
    .select("id, author_name, rating, body, date_label, verified, published, position")
    .order("position")
    .order("created_at");
  if (error) return { data: null, error: error.message };
  return {
    data: (data ?? []).map((row) => ({
      id: row.id,
      authorName: row.author_name,
      rating: row.rating,
      body: row.body,
      dateLabel: row.date_label,
      verified: row.verified,
      published: row.published,
      position: row.position,
    })),
    error: null,
  };
}

export async function saveReview(input: {
  id?: string;
  authorName: string;
  rating: number;
  body: string;
  dateLabel: string;
  verified: boolean;
  published: boolean;
}): Promise<QueryResult<string>> {
  const supabase = await createClient();
  const values = {
    author_name: input.authorName,
    rating: input.rating,
    body: input.body,
    date_label: input.dateLabel,
    verified: input.verified,
    published: input.published,
    updated_at: new Date().toISOString(),
  };
  if (input.id) {
    const { data, error } = await supabase.from("reviews").update(values).eq("id", input.id).select("id").single();
    if (error) return { data: null, error: error.message };
    return { data: data.id, error: null };
  }
  const { count } = await supabase.from("reviews").select("id", { count: "exact", head: true });
  const { data, error } = await supabase
    .from("reviews")
    .insert({ ...values, position: count ?? 0 })
    .select("id")
    .single();
  if (error) return { data: null, error: error.message };
  return { data: data.id, error: null };
}

export async function setReviewPublished(id: string, published: boolean): Promise<QueryResult<string>> {
  const supabase = await createClient();
  const { error } = await supabase.from("reviews").update({ published }).eq("id", id);
  if (error) return { data: null, error: error.message };
  return { data: id, error: null };
}

export async function deleteReview(id: string): Promise<QueryResult<string>> {
  const supabase = await createClient();
  const { error } = await supabase.from("reviews").delete().eq("id", id);
  if (error) return { data: null, error: error.message };
  return { data: id, error: null };
}
