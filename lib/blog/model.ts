import { z } from "zod";
import slugs from "../shop/productSlugs.json";

export const products = {
  "classic-tee": ["Custom car T-shirt", "tee"],
  "heavyweight-hoodie": ["Custom car hoodie", "hoodie"],
  "ceramic-mug": ["Custom car mug", "mug"],
  "satin-poster": ["Custom car poster", "poster-white"],
  "matte-canvas": ["Custom car canvas print", "canvas-black"],
} as const;
export const categories = [
  "Car culture",
  "Motorsport",
  "Film & TV",
  "Off-road",
  "Photo guides",
  "Gift ideas",
] as const;
export const photos = {
  nsx: ["/images/hero-img2.jpg", "Red Honda NSX in a parking garage"],
  supra: [
    "/images/gallery/builds/supra-before-1.jpg",
    "Silver Toyota Supra on grass",
  ],
  mustang: [
    "/images/gallery/builds/mustang-before-1.jpg",
    "Grey Mustang by a mountain road",
  ],
  trail: ["/images/catalog/mug.webp", "Land Cruiser mug on a workbench"],
  garage: ["/images/catalog/poster-white.webp", "MR2 poster on a garage wall"],
  shirt: ["/images/catalog/tee-detail.webp", "Red NSX on a black T-shirt"],
  hoodie: ["/images/catalog/hoodie.webp", "Supra hoodie beside a white Supra"],
  canvas: ["/images/catalog/canvas-black.webp", "Mustang canvas on a desk"],
} as const;
export const exampleByPhoto = {
  nsx: "nsx",
  shirt: "nsx",
  supra: "supra",
  hoodie: "supra",
  mustang: "mustang",
  canvas: "mustang",
  trail: "landcruiser",
  garage: "mr2",
} as const;
export const slugSchema = z
  .string()
  .max(100)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
export const studioFile = z.string().regex(/^[a-f0-9-]{36}\.webp$/);
export const COVER_OPTIONS_MAX = 12;
export const coverOption = z.object({
  file: studioFile,
  alt: z.string().trim().min(1).max(200),
});
export type CoverOption = z.infer<typeof coverOption>;
export const FIGURES_MAX = 3;
export const FIGURE_VERSIONS_MAX = 8;
const LONG_ARTICLE_WORDS = 600;
export const photoCredit = z.object({
  title: z.string().trim().min(1).max(250),
  author: z.string().trim().min(1).max(200),
  license: z.string().trim().min(1).max(60),
  licenseUrl: z
    .url({ protocol: /^https$/ })
    .max(500)
    .nullable(),
  sourceUrl: z
    .string()
    .max(1000)
    .regex(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:\S+$/),
});
export const figureVersion = coverOption.extend({
  width: z.number().int().positive().max(4000),
  height: z.number().int().positive().max(4000),
  credit: photoCredit.optional(),
});
export const figure = z
  .object({
    id: z.uuid(),
    section: z.number().int().min(0).max(100),
    file: studioFile,
    versions: z.array(figureVersion).min(1).max(FIGURE_VERSIONS_MAX),
  })
  .refine((f) => f.versions.some((v) => v.file === f.file), "Choose an image");
export type PhotoCredit = z.infer<typeof photoCredit>;
export type FigureVersion = z.infer<typeof figureVersion>;
export type Figure = z.infer<typeof figure>;
const apparelColors = ["black", "white", "navy", "grey"] as const;
export const showcaseProducts = {
  "classic-tee": { type: "t-shirt", noun: "T-shirt", colors: apparelColors },
  "heavyweight-hoodie": {
    type: "hoodie",
    noun: "hoodie",
    colors: apparelColors,
  },
  "ceramic-mug": { type: "mug", noun: "mug", colors: ["black", "white"] },
  "satin-poster": { type: "poster", noun: "poster", colors: ["black", "white"] },
  "matte-canvas": {
    type: "canvas",
    noun: "canvas print",
    colors: ["black", "white"],
  },
} as const;
export const showcaseLayouts = {
  "back-badge": "Large on the back, maker's badge on the chest",
  "back-car": "Large on the back, small car on the chest",
  front: "Large on the front only",
} as const;
export const showcaseFonts = {
  brandon: ["Brandon Grotesque Black", "brandon.otf"],
  eclipse: ["Eclipse", "eclipse.otf"],
  moderno: ["Moderno Sans Font", "moderno.ttf"],
  molot: ["Molot", "molot.otf"],
  monoton: ["Monoton", "monoton.ttf"],
  outrun: ["outrun future", "outrun.otf"],
  "road-rage": ["Road Rage", "road-rage.otf"],
  "space-quest": ["Space Quest", "space-quest.ttf"],
  stormfaze: ["Stormfaze", "stormfaze.ttf"],
  ultraquick: ["Ultraquick", "ultraquick.otf"],
} as const;
const keysOf = <T extends object>(value: T) =>
  Object.keys(value) as (keyof T & string)[];
const artworkText = z
  .string()
  .trim()
  .max(24)
  .regex(/^[\p{L}\p{N} .'/&-]*$/u, "Use letters and numbers only");
export const showcaseDesign = z.object({
  product: z.enum(keysOf(showcaseProducts)),
  layout: z.enum(keysOf(showcaseLayouts)),
  color: z.enum(apparelColors),
  background: z.string().regex(/^[a-z0-9-]{1,40}$/),
  title: artworkText,
  subtitle: artworkText,
  font: z.enum(keysOf(showcaseFonts)),
});
export const showcase = z.object({
  source: coverOption.extend({ credit: photoCredit.optional() }),
  car: z.object({
    name: z.string().trim().min(1).max(60),
    make: z
      .string()
      .regex(/^[a-z-]{1,30}$/)
      .nullable(),
  }),
  cutout: studioFile,
  design: showcaseDesign,
  artwork: coverOption,
  mockup: coverOption.nullable(),
});
export type ShowcaseDesign = z.infer<typeof showcaseDesign>;
export type Showcase = z.infer<typeof showcase>;
export type ShowcaseSource = Showcase["source"];
export const source = z.object({
  title: z.string().trim().min(1).max(250),
  url: z.url({ protocol: /^https$/ }).max(2048),
});
export const article = z.object({
  title: z.string().trim().min(1).max(110),
  description: z.string().trim().min(1).max(260),
  category: z.enum(categories),
  body: z.string().trim().min(1).max(30000),
  product: z.enum(productsKeys()),
  pitch: z.string().trim().min(1).max(240),
  photo: z.enum(Object.keys(photos) as (keyof typeof photos)[]),
  studio: studioFile.nullable(),
  image: studioFile.nullish(),
  options: z.array(coverOption).max(COVER_OPTIONS_MAX).optional(),
  figures: z.array(figure).max(FIGURES_MAX).optional(),
  showcase: showcase.nullish(),
  alt: z.string().trim().min(1).max(200),
  sources: z.array(source).max(12),
});
function productsKeys() {
  return Object.keys(products) as (keyof typeof products)[];
}
// Only complete articles may be scheduled or made public.
export const workingDraft = article.extend({
  description: z.string().trim().max(260),
  body: z.string().trim().max(30000),
  pitch: z.string().trim().max(240),
  alt: z.string().trim().max(200),
});
export type Article = z.infer<typeof article>;
export type Post = {
  weekly_slot?: string | null;
  slug: string;
  content: Article;
  publish_at: string | null;
  updated_at: string;
  cost_ref?: string;
};
export function productUrl(key: Article["product"]) {
  return "/product/" + slugs[key];
}
export function status(at: string | null, now = Date.now()) {
  return !at ? "Draft" : Date.parse(at) > now ? "Scheduled" : "Published";
}
export function publicationTime(
  action: "draft" | "schedule" | "publish",
  scheduled: string,
  previous: string | null,
  now = Date.now(),
) {
  if (action === "draft") return null;
  if (action === "publish")
    return previous && Date.parse(previous) <= now
      ? previous
      : new Date(now).toISOString();
  if (!Number.isFinite(Date.parse(scheduled)) || Date.parse(scheduled) <= now)
    throw new Error("Choose a future time.");
  return new Date(scheduled).toISOString();
}
export function modified(post: Post) {
  return new Date(
    Math.max(
      Date.parse(post.updated_at),
      post.publish_at ? Date.parse(post.publish_at) : 0,
    ),
  );
}
export function addCovers(
  content: Article,
  covers: CoverOption[],
  select: boolean,
): Article {
  if (!covers.length) return content;
  const options = [...(content.options ?? []), ...covers];
  const kept = options.slice(-COVER_OPTIONS_MAX);
  return {
    ...content,
    options: kept,
    ...(select ? { image: covers[0].file, alt: covers[0].alt } : {}),
  };
}
export function figuresWanted(body: string) {
  return body.trim().split(/\s+/).length >= LONG_ARTICLE_WORDS ? 3 : 2;
}
export function chosenVersion(item: Figure) {
  return item.versions.find((v) => v.file === item.file) ?? item.versions[0];
}
export function addVersion(item: Figure, version: FigureVersion): Figure {
  return {
    ...item,
    file: version.file,
    versions: [...item.versions, version].slice(-FIGURE_VERSIONS_MAX),
  };
}
export const canIllustrate = (credit?: PhotoCredit) =>
  !credit || !/\bSA\b/i.test(credit.license);
export function showcaseSources(content: Article): ShowcaseSource[] {
  return [
    ...(content.image ? [{ file: content.image, alt: content.alt }] : []),
    ...(content.figures ?? []).map((f) => {
      const { file, alt, credit } = chosenVersion(f);
      return { file, alt, ...(credit ? { credit } : {}) };
    }),
  ].filter((s) => s.alt && canIllustrate(s.credit));
}
export function publicFiles(content: Article) {
  const show = content.showcase;
  return [
    ...(content.figures ?? []).map((f) => chosenVersion(f).file),
    ...(show
      ? [show.source.file, show.artwork.file, show.mockup?.file ?? null]
      : []),
  ].filter((file): file is string => Boolean(file));
}
export const bodyBlocks = (body: string) => body.split(/\n\s*\n/);
export function sectionNames(body: string) {
  return [
    "Introduction",
    ...bodyBlocks(body)
      .filter((b) => b.startsWith("## "))
      .map((b) => b.slice(3).trim()),
  ];
}
export function placeFigures(body: string, figures: Figure[] = []) {
  const blocks = bodyBlocks(body);
  const headings = blocks.flatMap((b, i) => (b.startsWith("## ") ? [i] : []));
  const starts = [-1, ...headings];
  const used = new Map<number, number>();
  const placed = new Map<number, Figure[]>();
  for (const item of figures) {
    const section = Math.min(item.section, starts.length - 1);
    const start = starts[section];
    const end = starts[section + 1] ?? blocks.length;
    const nth = (used.get(section) ?? 0) + 1;
    used.set(section, nth);
    const at = Math.min(start + nth, end - 1);
    placed.set(at, [...(placed.get(at) ?? []), item]);
  }
  return placed;
}
export function coverUrl(post: Post) {
  return "/blog/" + post.slug + "/cover?v=" + Date.parse(post.updated_at);
}
