import { NextResponse } from "next/server";
import { checkImageBuffer, imageError, readBodyWithLimit, rejectLargeBody } from "@/lib/api/imageInput";
import { SHARE_ARTWORK_MAX_BYTES } from "./path";

type ArtworkUpload = { artwork: Buffer; response?: undefined } | { artwork?: undefined; response: Response };

export async function readArtworkUpload(request: Request): Promise<ArtworkUpload> {
  const tooLarge = rejectLargeBody(request, SHARE_ARTWORK_MAX_BYTES);
  if (tooLarge) return { response: tooLarge };
  const body = await readBodyWithLimit(request, SHARE_ARTWORK_MAX_BYTES);
  if (!body) return { response: NextResponse.json({ error: "This artwork is too large to share." }, { status: 413 }) };
  const image = checkImageBuffer(body, SHARE_ARTWORK_MAX_BYTES, ["image/png"]);
  return image.ok ? { artwork: image.buffer } : { response: imageError(image) };
}
