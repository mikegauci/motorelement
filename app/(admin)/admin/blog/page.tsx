import { weekOf } from "@/lib/blog/weekly";
import { STATIC_GALLERY_BUILDS } from "@/lib/shop/galleryBuilds";
import { requireAdmin } from "@/lib/auth/admin";
import { requireServiceClient } from "@/lib/supabase/storage";
import { listJobs } from "@/lib/blog/jobs";
import { readCosts, summarizeCosts } from "@/lib/supabase/queries/aiCosts";
import { Editor } from "./Editor";
export default async function BlogAdmin() {
  await requireAdmin();
  const [{ data, error }, jobs, costs] = await Promise.all([
    requireServiceClient()
      .from("blog_posts")
      .select("*")
      .order("updated_at", { ascending: false }),
    listJobs().catch(() => []),
    readCosts(true).catch(() => []),
  ]);
  if (error)
    return (
      <p className="p-8">
        Blog unavailable. Check that the blog migration has been applied.
      </p>
    );
  return (
    <Editor
      builds={STATIC_GALLERY_BUILDS}
      initial={data}
      initialJobs={jobs}
      initialCosts={summarizeCosts(costs).posts}
      week={weekOf()}
      enabled={Boolean(process.env.OPENAI_API_KEY)}
    />
  );
}
