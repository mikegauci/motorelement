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
export function coverUrl(post: Post) {
  return "/blog/" + post.slug + "/cover?v=" + Date.parse(post.updated_at);
}
