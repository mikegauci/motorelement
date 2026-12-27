import { renderListingPreview } from "@/lib/customersCorner/artwork";
import { listingArtwork } from "@/lib/customersCorner/listings";
import { CARD_IMAGE_WIDTH, PAGE_IMAGE_WIDTH, parsePreviewFile } from "@/lib/customersCorner/path";
import { cornerAccess } from "@/lib/customersCorner/settings";

export const dynamic = "force-dynamic";

const NOT_FOUND = { status: 404, headers: { "Cache-Control": "private, no-store" } };

export async function GET(request: Request, { params }: { params: Promise<{ slug: string; file: string }> }) {
  const { slug, file } = await params;
  const options = parsePreviewFile(file);
  const access = options ? await cornerAccess() : "closed";
  const listing = access === "closed" ? null : await listingArtwork(slug);
  if (!options || !listing) return new Response(null, NOT_FOUND);
  const small = new URL(request.url).searchParams.get("w") === String(CARD_IMAGE_WIDTH);
  const image = await renderListingPreview(listing.artwork, listing.mainSide, options, small ? CARD_IMAGE_WIDTH : PAGE_IMAGE_WIDTH);
  if (!image) return new Response(null, NOT_FOUND);
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": access === "open" ? "public, max-age=300, s-maxage=300" : "private, no-store",
    },
  });
}
