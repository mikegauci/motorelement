import { unstable_cache } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import { DEFAULT_CONTENT, DEFAULT_FAQ_GROUPS, DEFAULT_REVIEWS } from "./defaults";
import { CONTENT_SCHEMAS, type ContentData, type ContentKey } from "./schemas";
import { FAQ_TAG, REVIEWS_TAG, contentTag } from "./tags";

const CACHE_SECONDS = 3600;
const ANNOUNCEMENT_CACHE_SECONDS = 300;

export interface PublicFaqItem {
  question: string;
  answer: string;
}

interface PublicFaqGroup {
  slug: string;
  title: string;
  items: PublicFaqItem[];
}

export interface PublicReview {
  id: string;
  authorName: string;
  rating: number;
  body: string;
  dateLabel: string;
  verified: boolean;
}

async function fetchContentRow(key: ContentKey) {
  const { data, error } = await createPublicClient()
    .from("site_content")
    .select("data")
    .eq("key", key)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.data ?? null;
}

export async function getContent<K extends ContentKey>(key: K): Promise<ContentData<K>> {
  try {
    const raw = await unstable_cache(() => fetchContentRow(key), ["site-content", key], {
      tags: [contentTag(key)],
      revalidate: key === "announcement" ? ANNOUNCEMENT_CACHE_SECONDS : CACHE_SECONDS,
    })();
    const parsed = CONTENT_SCHEMAS[key].safeParse(raw);
    if (parsed.success) return parsed.data as ContentData<K>;
    if (raw !== null) console.error(`[content] invalid ${key}`, parsed.error.issues[0]);
  } catch (error) {
    console.error(`[content] failed to load ${key}`, error);
  }
  return DEFAULT_CONTENT[key];
}

interface FaqRows {
  groups: PublicFaqGroup[];
  home: PublicFaqItem[];
}

async function fetchFaqs(): Promise<FaqRows> {
  const { data, error } = await createPublicClient()
    .from("faq_groups")
    .select("slug, title, position, faq_items(question, answer, position, home_position, published)")
    .order("position");
  if (error) throw new Error(error.message);

  const home: { item: PublicFaqItem; position: number }[] = [];
  const groups = (data ?? []).map((group) => {
    const items = [...group.faq_items]
      .filter((item) => item.published)
      .sort((a, b) => a.position - b.position);
    for (const item of items) {
      if (item.home_position !== null) {
        home.push({ item: { question: item.question, answer: item.answer }, position: item.home_position });
      }
    }
    return {
      slug: group.slug,
      title: group.title,
      items: items.map((item) => ({ question: item.question, answer: item.answer })),
    };
  });

  return {
    groups: groups.filter((group) => group.items.length > 0),
    home: home.sort((a, b) => a.position - b.position).map((entry) => entry.item),
  };
}

async function getFaqRows(): Promise<FaqRows> {
  try {
    return await unstable_cache(fetchFaqs, ["faq"], { tags: [FAQ_TAG], revalidate: CACHE_SECONDS })();
  } catch (error) {
    console.error("[content] failed to load faqs", error);
    return {
      groups: DEFAULT_FAQ_GROUPS,
      home: DEFAULT_FAQ_GROUPS.flatMap((group) => group.items)
        .filter((item) => item.homePosition !== null)
        .sort((a, b) => (a.homePosition ?? 0) - (b.homePosition ?? 0)),
    };
  }
}

export async function getFaqGroups() {
  return (await getFaqRows()).groups;
}

export async function getHomeFaqs() {
  return (await getFaqRows()).home;
}

async function fetchReviews(): Promise<PublicReview[]> {
  const { data, error } = await createPublicClient()
    .from("reviews")
    .select("id, author_name, rating, body, date_label, verified")
    .eq("published", true)
    .order("position")
    .order("created_at");
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: row.id,
    authorName: row.author_name,
    rating: row.rating,
    body: row.body,
    dateLabel: row.date_label,
    verified: row.verified,
  }));
}

export async function getPublishedReviews(): Promise<PublicReview[]> {
  try {
    return await unstable_cache(fetchReviews, ["reviews"], { tags: [REVIEWS_TAG], revalidate: CACHE_SECONDS })();
  } catch (error) {
    console.error("[content] failed to load reviews", error);
    return DEFAULT_REVIEWS.map((review, index) => ({ id: `default-${index}`, ...review }));
  }
}
