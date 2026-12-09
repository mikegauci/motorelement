"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { adminAction, fail, ok } from "@/lib/admin/action";
import {
  CONTENT_KEYS,
  CONTENT_SCHEMAS,
  faqItemSchema,
  reviewSchema,
  type ContentData,
  type ContentKey,
} from "@/lib/content/schemas";
import { FAQ_TAG, REVIEWS_TAG, contentTag } from "@/lib/content/tags";
import { siteContentPathFromUrl } from "@/lib/content/images";
import {
  createFaqGroup,
  deleteFaqGroup,
  deleteFaqItem,
  deleteReview,
  removeSiteContentObjects,
  reorderFaqGroups,
  reorderFaqItems,
  reorderHomeFaqs,
  reorderReviews,
  saveContent,
  saveFaqItem,
  saveReview,
  setReviewPublished,
  updateFaqGroup,
} from "@/lib/supabase/queries/content";

function replacedHeroImages(previous: ContentData<"hero"> | null, next: ContentData<"hero">) {
  if (!previous) return [];
  const kept = new Set([next.mobileImage.src, next.desktopImage.src]);
  return [previous.mobileImage.src, previous.desktopImage.src]
    .filter((src) => !kept.has(src))
    .map(siteContentPathFromUrl)
    .filter((path): path is string => path !== null);
}

function describeIssue(issue: z.core.$ZodIssue) {
  const path = issue.path.map((part) => (typeof part === "number" ? `#${part + 1}` : String(part))).join(" › ");
  return path ? `${path}: ${issue.message}` : issue.message;
}

export const saveContentAction = adminAction(
  z.object({ key: z.enum(CONTENT_KEYS as [ContentKey, ...ContentKey[]]), data: z.unknown() }),
  async ({ key, data }, { user }) => {
    const parsed = CONTENT_SCHEMAS[key].safeParse(data);
    if (!parsed.success) return fail(describeIssue(parsed.error.issues[0]));
    const { data: previous, error } = await saveContent(key, parsed.data as ContentData<typeof key>, user.id);
    if (error) return fail(error);
    if (key === "hero") {
      await removeSiteContentObjects(
        replacedHeroImages(previous as ContentData<"hero"> | null, parsed.data as ContentData<"hero">)
      );
    }
    revalidateTag(contentTag(key));
    revalidatePath("/admin/content", "layout");
    return ok(undefined, "Saved and published");
  }
);

function revalidateFaqs() {
  revalidateTag(FAQ_TAG);
  revalidatePath("/admin/content/faq");
}

function revalidateReviews() {
  revalidateTag(REVIEWS_TAG);
  revalidatePath("/admin/content/reviews");
}

const orderedIds = z.array(z.uuid()).min(1).max(500);

const groupInput = z.object({
  slug: z
    .string()
    .trim()
    .min(1, "Required")
    .max(40)
    .regex(/^[a-z0-9-]+$/, "Lowercase letters, numbers and dashes only"),
  title: z.string().trim().min(1, "Required").max(80),
});

export const createFaqGroupAction = adminAction(groupInput, async ({ slug, title }) => {
  const { error } = await createFaqGroup(slug, title);
  if (error) return fail(error);
  revalidateFaqs();
  return ok(undefined, "Group added");
});

export const updateFaqGroupAction = adminAction(
  groupInput.extend({ id: z.uuid() }),
  async ({ id, slug, title }) => {
    const { error } = await updateFaqGroup(id, slug, title);
    if (error) return fail(error);
    revalidateFaqs();
    return ok(undefined, "Group saved");
  }
);

export const deleteFaqGroupAction = adminAction(z.object({ id: z.uuid() }), async ({ id }) => {
  const { error } = await deleteFaqGroup(id);
  if (error) return fail(error);
  revalidateFaqs();
  return ok(undefined, "Group deleted");
});

export const reorderFaqGroupsAction = adminAction(z.object({ orderedIds }), async (input) => {
  const { error } = await reorderFaqGroups(input.orderedIds);
  if (error) return fail(error);
  revalidateFaqs();
  return ok(undefined, "Order saved");
});

export const saveFaqItemAction = adminAction(
  faqItemSchema.extend({
    id: z.uuid().optional(),
    groupId: z.uuid(),
    published: z.boolean(),
    showOnHome: z.boolean(),
  }),
  async (input) => {
    const { error } = await saveFaqItem(input);
    if (error) return fail(error);
    revalidateFaqs();
    return ok(undefined, input.id ? "Question saved" : "Question added");
  }
);

export const deleteFaqItemAction = adminAction(z.object({ id: z.uuid() }), async ({ id }) => {
  const { error } = await deleteFaqItem(id);
  if (error) return fail(error);
  revalidateFaqs();
  return ok(undefined, "Question deleted");
});

export const reorderFaqItemsAction = adminAction(z.object({ orderedIds }), async (input) => {
  const { error } = await reorderFaqItems(input.orderedIds);
  if (error) return fail(error);
  revalidateFaqs();
  return ok(undefined, "Order saved");
});

export const reorderHomeFaqsAction = adminAction(z.object({ orderedIds }), async (input) => {
  const { error } = await reorderHomeFaqs(input.orderedIds);
  if (error) return fail(error);
  revalidateFaqs();
  return ok(undefined, "Homepage order saved");
});

export const saveReviewAction = adminAction(
  reviewSchema.extend({ id: z.uuid().optional() }),
  async (input) => {
    const { error } = await saveReview(input);
    if (error) return fail(error);
    revalidateReviews();
    return ok(undefined, input.id ? "Review saved" : "Review added");
  }
);

export const setReviewPublishedAction = adminAction(
  z.object({ id: z.uuid(), published: z.boolean() }),
  async ({ id, published }) => {
    const { error } = await setReviewPublished(id, published);
    if (error) return fail(error);
    revalidateReviews();
    return ok(undefined, published ? "Review published" : "Review hidden");
  }
);

export const deleteReviewAction = adminAction(z.object({ id: z.uuid() }), async ({ id }) => {
  const { error } = await deleteReview(id);
  if (error) return fail(error);
  revalidateReviews();
  return ok(undefined, "Review deleted");
});

export const reorderReviewsAction = adminAction(z.object({ orderedIds }), async (input) => {
  const { error } = await reorderReviews(input.orderedIds);
  if (error) return fail(error);
  revalidateReviews();
  return ok(undefined, "Order saved");
});
