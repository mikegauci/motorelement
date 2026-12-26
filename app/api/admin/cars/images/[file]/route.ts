import { requireAdminApi } from "@/lib/auth/admin";
import { downloadCarImage } from "@/lib/cars/storage";

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const auth = await requireAdminApi();
  if (auth.response) return auth.response;
  const image = await downloadCarImage((await params).file);
  if (!image) return new Response(null, { status: 404 });
  return new Response(image, {
    headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store" },
  });
}
