import { z } from "zod";

export const CONTENT_ICON_NAMES = [
  "upload",
  "sparkles",
  "shirt",
  "award",
  "truck",
  "shield-check",
  "zap",
  "globe",
  "pen-tool",
  "star",
  "heart",
  "package",
] as const;

export type ContentIconName = (typeof CONTENT_ICON_NAMES)[number];

export const ANNOUNCEMENT_TONES = ["ignition", "obsidian", "white"] as const;

export type AnnouncementTone = (typeof ANNOUNCEMENT_TONES)[number];

const text = (max: number) => z.string().trim().min(1, "Required").max(max);
const optionalText = (max: number) => z.string().trim().max(max);

const contentLink = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) => value === "" || /^\/(?!\/)/.test(value) || /^https:\/\//.test(value) || /^mailto:/.test(value),
    "Use a site path like /shipping, an https:// URL or mailto:"
  );

const imageSchema = z.object({
  src: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .refine((value) => /^\/(?!\/)/.test(value) || /^https:\/\//.test(value), "Invalid image URL"),
  width: z.number().int().min(1).max(10000),
  height: z.number().int().min(1).max(10000),
});

export type ContentImage = z.infer<typeof imageSchema>;

const iconCard = z.object({
  icon: z.enum(CONTENT_ICON_NAMES),
  title: text(80),
  description: text(300),
});

export type IconCard = z.infer<typeof iconCard>;

const heroSchema = z.object({
  eyebrow: text(120),
  line1: text(40),
  line2: text(40),
  line3: text(40),
  body: text(400),
  note: optionalText(120),
  alt: text(200),
  mobileImage: imageSchema,
  desktopImage: imageSchema,
});

const howItWorksSchema = z.object({
  eyebrow: text(60),
  title: text(80),
  steps: z
    .array(z.object({ title: text(40), description: text(300), icon: z.enum(CONTENT_ICON_NAMES) }))
    .length(3),
});

const trustStripSchema = z.object({
  items: z.array(iconCard).length(4),
});

const ctaBannerSchema = z.object({
  title: text(80),
  body: text(300),
});

const aboutSchema = z.object({
  heroBrand: text(60),
  heroLine1: text(40),
  heroLine2: text(40),
  heroBody: text(400),
  originEyebrow: text(60),
  originTitle: text(80),
  originBody: text(4000),
  craftEyebrow: text(60),
  craftTitle: text(80),
  craftSubtitle: text(300),
  craftPaths: z.array(z.object({ icon: z.enum(CONTENT_ICON_NAMES), title: text(60), description: text(500) })).length(2),
  valuesEyebrow: text(60),
  valuesTitle: text(80),
  valuesSubtitle: text(300),
  values: z.array(iconCard).length(4),
});

const dateTime = z
  .string()
  .trim()
  .refine((value) => value === "" || !Number.isNaN(Date.parse(value)), "Invalid date");

const announcementSchema = z
  .object({
    enabled: z.boolean(),
    text: z.string().trim().max(160),
    link: contentLink,
    tone: z.enum(ANNOUNCEMENT_TONES),
    dismissible: z.boolean(),
    startsAt: dateTime,
    endsAt: dateTime,
  })
  .refine((value) => !value.enabled || value.text.length > 0, {
    message: "Add a message before switching the bar on",
    path: ["text"],
  })
  .refine(
    (value) => !value.startsAt || !value.endsAt || Date.parse(value.startsAt) < Date.parse(value.endsAt),
    { message: "End must be after start", path: ["endsAt"] }
  );

const conversionSchema = z.object({
  firstOrderPopup: z.boolean(),
  recentOrderToasts: z.boolean(),
});

const policySchema = z.object({
  eyebrow: text(40),
  title: text(80),
  updated: optionalText(60),
  intro: optionalText(4000),
  sections: z
    .array(
      z.object({
        anchor: z
          .string()
          .trim()
          .max(40)
          .regex(/^[a-z0-9-]*$/, "Lowercase letters, numbers and dashes only"),
        title: text(120),
        body: text(8000),
      })
    )
    .min(1)
    .max(30),
});

export const POLICY_SLUGS = ["shipping", "returns", "privacy", "terms"] as const;

export type PolicySlug = (typeof POLICY_SLUGS)[number];

export const CONTENT_SCHEMAS = {
  hero: heroSchema,
  how_it_works: howItWorksSchema,
  trust_strip: trustStripSchema,
  cta_banner: ctaBannerSchema,
  about: aboutSchema,
  announcement: announcementSchema,
  conversion: conversionSchema,
  policy_shipping: policySchema,
  policy_returns: policySchema,
  policy_privacy: policySchema,
  policy_terms: policySchema,
} as const;

export type ContentKey = keyof typeof CONTENT_SCHEMAS;

export type ContentData<K extends ContentKey> = z.infer<(typeof CONTENT_SCHEMAS)[K]>;

export const CONTENT_KEYS = Object.keys(CONTENT_SCHEMAS) as ContentKey[];

export function policyKey(slug: PolicySlug) {
  return `policy_${slug}` as const;
}

export const faqItemSchema = z.object({
  question: text(300),
  answer: text(4000),
});

export const reviewSchema = z.object({
  authorName: text(80),
  rating: z.coerce.number().int().min(1).max(5),
  body: text(1000),
  dateLabel: optionalText(40),
  verified: z.boolean(),
  published: z.boolean(),
});
