import sharp from "sharp";
import { published } from "@/lib/blog/queries";
import { photos } from "@/lib/blog/model";
import { requireServiceClient } from "@/lib/supabase/storage";
export const dynamic = "force-dynamic";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const [post] = await published((await params).slug);
  if (!post) return new Response(null, { status: 404 });
  const { photo, studio, image } = post.content;
  const stored = image ?? studio;
  const file = stored
    ? await requireServiceClient().storage.from("blog-studio").download(stored)
    : null;
  if (file?.error) return new Response(null, { status: 503 });
  const input = file?.data
    ? Buffer.from(await file.data.arrayBuffer())
    : process.cwd() + "/public" + photos[photo][0];
  const data = await sharp(input)
    .resize(1200, 630, {
      fit: studio && !image ? "contain" : "cover",
      background: "#18181b",
    })
    .flatten({ background: "#18181b" })
    .webp({ quality: 88 })
    .toBuffer();
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, max-age=300",
    },
  });
}
