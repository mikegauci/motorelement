import { downloadSharedPicture, findSharedDesign, type SharedDesign } from "./designs";

export async function sharedImageResponse(
  params: Promise<{ token: string }>,
  render: (picture: Buffer, design: SharedDesign) => Promise<Buffer> | Buffer
) {
  const design = await findSharedDesign((await params).token);
  const picture = design && (await downloadSharedPicture(design));
  if (!design || !picture) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(await render(picture, design)), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, noimageindex" },
  });
}
