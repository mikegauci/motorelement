import { carImages } from "@/lib/cars/model";
import { publishedCar } from "@/lib/cars/queries";
import { downloadCarImage } from "@/lib/cars/storage";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string; file: string }> }) {
  const { slug, file } = await params;
  const car = await publishedCar(slug);
  const image = car && carImages(car).some(({ src }) => src === file) ? await downloadCarImage(file) : null;
  if (!image) return new Response(null, { status: 404 });
  return new Response(image, {
    headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=3600" },
  });
}
