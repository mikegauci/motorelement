import { z } from "zod";
import { PRODUCT_TYPES, type ProductType } from "@/types/product";
import { CAR_SLUG_MAX, CAR_SLUG_PATTERN, CARS_PATH, carPath, isReservedCarSlug } from "./path";

export { CARS_PATH, carPath };

const UPLOADED_FILE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;
const SITE_FILE = /^\/images\/(gallery\/builds|catalog|cars)\/[a-z0-9-]+\.(jpe?g|png|webp)$/;

export function isUploadedCarImage(src: string) {
  return UPLOADED_FILE.test(src);
}

export const carSlugSchema = z
  .string()
  .trim()
  .min(2, "Use at least 2 characters")
  .max(CAR_SLUG_MAX, `Use ${CAR_SLUG_MAX} characters or fewer`)
  .regex(CAR_SLUG_PATTERN, "Use lowercase letters, numbers and single dashes")
  .refine((slug) => !isReservedCarSlug(slug), "This address is reserved");

const imageSchema = z.object({
  src: z.string().refine((src) => UPLOADED_FILE.test(src) || SITE_FILE.test(src), "Upload this image again"),
  alt: z.string().trim().max(200, "Use 200 characters or fewer"),
  width: z.number().int().positive().max(10000),
  height: z.number().int().positive().max(10000),
});

const text = (max: number) => z.string().trim().max(max, `Use ${max} characters or fewer`);

export const carDraftSchema = z.object({
  slug: carSlugSchema,
  name: text(60).min(1, "Enter the car's name"),
  short_name: text(40).min(1, "Enter a short name"),
  intro: text(400),
  seo_title: text(80),
  seo_description: text(200),
  gift_copy: text(400),
  generations: z.array(z.object({ name: text(60), tip: text(240) })).max(12, "Use 12 generations or fewer"),
  images: z.object({
    before: imageSchema.optional(),
    after: imageSchema.optional(),
    cutout: imageSchema.optional(),
    gift: imageSchema.optional(),
    products: z
      .partialRecord(z.enum(PRODUCT_TYPES as [ProductType, ...ProductType[]]), imageSchema)
      .default({}),
  }),
});

export type CarImage = z.infer<typeof imageSchema>;
export type CarDraft = z.infer<typeof carDraftSchema>;
export type CarPage = CarDraft & {
  id: string;
  sort_order: number;
  published_at: string | null;
  updated_at: string;
};

export function publishProblems(car: CarDraft): string[] {
  const { before, after, gift, products } = car.images;
  const missing = [
    [before, "Add the before photo"],
    [!before || before.alt, "Describe the before photo"],
    [after, "Add the after artwork"],
    [!after || after.alt, "Describe the after artwork"],
    [!gift || gift.alt, "Describe the gift photo"],
    [Object.values(products).every((image) => image.alt), "Describe every product photo"],
    [car.intro, "Write the introduction"],
    [car.gift_copy, "Write the gift advice"],
    [car.seo_title, "Write the search title"],
    [car.seo_description, "Write the search description"],
    [car.generations.length, "Add at least one generation"],
    [car.generations.every(({ name, tip }) => name && tip), "Give every generation a name and a photo tip"],
  ] as const;
  return missing.filter(([present]) => !present).map(([, message]) => message);
}

export function carImages(car: Pick<CarDraft, "images">): CarImage[] {
  const { products, ...rest } = car.images;
  return [...Object.values(rest), ...Object.values(products)].filter((image): image is CarImage => !!image);
}

export type CarImageUrl = (car: Pick<CarPage, "slug">, src: string) => string;

export const publicCarImageUrl: CarImageUrl = ({ slug }, src) =>
  isUploadedCarImage(src) ? `${carPath(slug)}/images/${src}` : src;

export const staffCarImageUrl: CarImageUrl = (_car, src) =>
  isUploadedCarImage(src) ? `/api/admin/cars/images/${src}` : src;

export function withArticle(shortName: string) {
  const [word] = shortName.split(/[\s/-]/);
  const spelledOut = /^[A-Z0-9]+$/.test(word);
  const vowelSound = spelledOut ? /^(?:[AEFHILMNORSX]|8|11|18)/.test(word) : /^[AEIOaeio]/.test(word);
  return `${vowelSound ? "an" : "a"} ${shortName}`;
}

export function slugFromName(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
}
