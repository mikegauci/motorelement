import { weekOf } from "@/lib/blog/weekly";
import { STATIC_GALLERY_BUILDS } from "@/lib/shop/galleryBuilds";
import { requireAdmin } from "@/lib/auth/admin";
import { requireServiceClient } from "@/lib/supabase/storage";
import { Editor } from "./Editor";
export default async function BlogAdmin() {
  await requireAdmin();
  const { data, error } = await requireServiceClient()
    .from("blog_posts")
    .select("*")
    .order("updated_at", { ascending: false });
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
      week={weekOf()}
      enabled={Boolean(process.env.OPENAI_API_KEY)}
    />
  );
}
