import { z } from "zod";
import { isCornerBrand } from "./brands";
import { LISTING_TYPES } from "./path";

const FIRST_CAR_YEAR = 1885;

function instagramHandle(value: string) {
  return value
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "")
    .replace(/^@/, "")
    .replace(/[/?#].*$/, "")
    .toLowerCase();
}

export const listingDetailsSchema = z.object({
  brand: z.string().refine(isCornerBrand, "Choose a brand"),
  model: z.string().trim().min(1, "Enter the model").max(60, "Use 60 characters or fewer"),
  year: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || (/^\d{4}$/.test(value) && Number(value) >= FIRST_CAR_YEAR && Number(value) <= new Date().getFullYear() + 1),
      "Enter a year such as 1994, or leave it empty"
    )
    .transform((value) => (value ? Number(value) : null)),
  first_name: z
    .string()
    .trim()
    .min(1, "Enter a first name")
    .transform((value) => value.split(/\s+/)[0])
    .refine((value) => value.length <= 40, "Use 40 characters or fewer"),
  instagram: z
    .string()
    .transform(instagramHandle)
    .refine((value) => value === "" || /^[a-z0-9._]{1,30}$/.test(value), "Enter an Instagram handle, or leave it empty")
    .transform((value) => value || null),
  product_types: z.array(z.enum(LISTING_TYPES)).min(1, "Choose at least one product"),
});

export type ListingDetails = z.output<typeof listingDetailsSchema>;

export type ListingProblems = Partial<Record<keyof ListingDetails | "agreed", string>>;

export function listingProblems({ agreed, ...input }: z.input<typeof listingDetailsSchema> & { agreed: boolean }): ListingProblems | null {
  const result = listingDetailsSchema.safeParse(input);
  const problems: ListingProblems = {};
  for (const { path, message } of result.error?.issues ?? []) problems[path[0] as keyof ListingDetails] ??= message;
  if (!agreed) problems.agreed = "Confirm this before listing your design";
  return Object.keys(problems).length > 0 ? problems : null;
}
