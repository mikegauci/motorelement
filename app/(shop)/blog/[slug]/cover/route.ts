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
  const { photo, studio, category } = post.content;
  const file = studio
    ? await requireServiceClient().storage.from("blog-studio").download(studio)
    : null;
  if (file?.error) return new Response(null, { status: 503 });
  const input = file?.data
    ? Buffer.from(await file.data.arrayBuffer())
    : process.cwd() + "/public" + photos[photo][0];
  const label = category.toUpperCase().replaceAll("&", "&amp;");
  const strip = Buffer.from(
    `<svg width="1200" height="56" xmlns="http://www.w3.org/2000/svg"><rect width="1200" height="56" fill="#101012"/><path d="M32 13h9L30 43h-9zM46 13h9L44 43h-9z" fill="#ff343d"/><g fill="white" font-family="sans-serif" font-weight="bold" font-size="21" letter-spacing="3"><text x="70" y="36">MOTOR ELEMENT</text><text x="1170" y="36" text-anchor="end">${label}</text></g></svg>`,
  );
  const data = await sharp(input)
    .resize(1200, 574, {
      fit: studio ? "contain" : "cover",
      background: "#18181b",
    })
    .flatten({ background: "#18181b" })
    .extend({ bottom: 56 })
    .composite([{ input: strip, gravity: "south" }])
    .webp({ quality: 88 })
    .toBuffer();
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, max-age=300",
    },
  });
}
