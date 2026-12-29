import { isCronRequest } from "@/lib/api/cron";
import { requireServiceClient } from "@/lib/supabase/storage";
import { studioFile } from "@/lib/blog/model";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!isCronRequest(request) || process.env.VERCEL_ENV !== "production")
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  const db = requireServiceClient();
  const { data, error } = await db.rpc("retire_unused_blog_files");
  const files = studioFile.array().max(50).safeParse(data);
  if (error || !files.success)
    return Response.json({ error: "Unable to check unused images" }, { status: 500 });
  if (!files.data.length) return Response.json({ removed: 0 });
  const result = await db.storage.from("blog-studio").remove(files.data);
  if (result.error)
    return Response.json({ error: "Storage cleanup failed" }, { status: 502 });
  return Response.json({ removed: result.data.length });
}
