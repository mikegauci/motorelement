import { SHARE_THEME_HEADER } from "./path";
import { downloadSharedPicture, findSharedDesign, type SharedDesign } from "./designs";

export async function sharedImageResponse(
  params: Promise<{ token: string }>,
  render: (picture: Buffer, design: SharedDesign) => Promise<Buffer> | Buffer
) {
  const design = await findSharedDesign((await params).token);
  if (!design) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  // Only a missing design means the browser can safely discard its removal key.
  const picture = await downloadSharedPicture(design);
  if (!picture) return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(await render(picture, design)), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, noimageindex",
      [SHARE_THEME_HEADER]: design.theme,
    },
  });
}
