import { published } from "@/lib/blog/queries";
import { publicFiles } from "@/lib/blog/model";
import { requireServiceClient } from "@/lib/supabase/storage";
export const dynamic = "force-dynamic";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ slug: string; file: string }> },
) {
  const { slug, file } = await params;
  const [post] = await published(slug);
  if (!post || !publicFiles(post.content).includes(file))
    return new Response(null, { status: 404 });
  const { data } = await requireServiceClient()
    .storage.from("blog-studio")
    .download(file);
  if (!data) return new Response(null, { status: 503 });
  return new Response(data, {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, max-age=300",
    },
  });
}
