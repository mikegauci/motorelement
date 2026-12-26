import { cache } from "react";
import { createPublicClient } from "@/lib/supabase/public";
import { slugSchema, type Post } from "./model";

export const published = cache(async (slug?: string): Promise<Post[]> => {
  if (slug && !slugSchema.safeParse(slug).success) return [];
  const db = createPublicClient();
  let query = db
    .from("blog_posts")
    .select("*")
    .lte("publish_at", new Date().toISOString())
    .order("publish_at", { ascending: false })
    .order("slug");
  if (slug) query = query.eq("slug", slug);
  const { data, error } = await query;
  if (error) {
    if (error.code === "PGRST205" || error.code === "42P01") return [];
    throw new Error("Could not load blog posts");
  }
  return data as unknown as Post[];
});
