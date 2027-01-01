import path from "node:path";
import sharp from "sharp";

// Existing transparent cutouts from the December 31 Honda batch in Generations.
const sources = {
  ef: "e2b565a0-dc1b-4bc5-96ca-6bcc67d0b917",
  eg: "1da7915c-96b7-42bc-8ab4-8c508cf6416f",
  ek: "b8f1b218-3ac6-4b9d-8a29-5fb81f415add",
  ep3: "b7367d7d-1c40-4bbc-9d99-a456d3225459",
  si: "7d3afdf0-a641-4428-80fc-b5c92ac1853e",
  fk8: "793b38e5-7832-4e13-a9dd-766121e25d07",
  fl5: "c1d41869-7d2b-46d9-94c5-e74cd15b872e",
};

type Model = keyof typeof sources;
type Placement = [model: Model, centerX: number, centerY: number, width: number, height: number];

// Each placement uses the native pixel dimensions of its background template.
const placements = new Map<string, Placement>([
  ["ef", ["ef", 600, 724, 1020, 508]],
  ["eg", ["eg", 600, 708, 1020, 536]],
  ["ek", ["ek", 600, 708, 1020, 536]],
  ["ep3", ["ep3", 600, 699, 1020, 522]],
  ["si", ["si", 600, 708, 1020, 536]],
  ["fk8", ["fk8", 600, 708, 1020, 536]],
  ["fl5", ["fl5", 600, 708, 1020, 536]],
  ["studio", ["ek", 800, 600, 1350, 920]],
  ["cutout", ["ek", 245, 114, 490, 229]],
  ["after", ["ek", 800, 703, 969, 509]],
  ["t-shirt", ["ef", 1126, 513, 299, 149]],
  ["hoodie", ["fk8", 1126, 579, 270, 142]],
  ["mug", ["si", 496, 677, 372, 196]],
  ["poster", ["eg", 627, 686, 558, 293]],
  ["canvas", ["fl5", 627, 699, 678, 356]],
]);

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const name = /^civic-([a-z0-9-]+)\.webp$/.exec(file)?.[1];
  const placement = name && placements.get(name);
  if (!placement) return new Response(null, { status: 404 });

  const [model, x, y, width, height] = placement;
  const root = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const url = `${root}/storage/v1/object/public/car-images/cutouts/${sources[model]}.png`;
  const source = await fetch(url, { next: { revalidate: 86400 } });
  if (!source.ok) return new Response(null, { status: 502 });
  const trimmed = await sharp(await source.arrayBuffer()).trim().png().toBuffer();
  const { data: input, info } = await sharp(trimmed)
    .resize(width, height, { fit: "inside" })
    .png()
    .toBuffer({ resolveWithObject: true });
  const base = name === "cutout"
    ? sharp({ create: { width, height, channels: 4, background: "#0000" } })
    : sharp(path.join(process.cwd(), "lib/cars/civic", name + ".webp"));
  const image = await base
    .composite([{ input, left: Math.round(x - info.width / 2), top: Math.round(y - info.height / 2) }])
    .webp({ quality: 93 })
    .toBuffer();
  return new Response(new Uint8Array(image), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=3600, s-maxage=86400" },
  });
}
