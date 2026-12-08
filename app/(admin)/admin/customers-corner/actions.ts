"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction, fail, ok } from "@/lib/admin/action";
import {
  getCornerItemForReview,
  saveCornerBuild,
  setCornerBuildFeatured,
  type CornerItem,
} from "@/lib/supabase/queries/customersCorner";
import {
  cornerUploadUrl,
  createCornerUpload,
  isCornerUploadPath,
  publishCornerAsset,
  removeCornerAssets,
  sourceObject,
} from "@/lib/customersCorner/assets";

function revalidateCorner() {
  revalidatePath("/");
  revalidatePath("/customers-corner");
  revalidatePath("/admin/customers-corner");
}

async function resolveAsset(
  item: CornerItem,
  name: "photo" | "mockup",
  upload: string | undefined
): Promise<{ url: string; created: boolean } | null> {
  if (upload) return { url: cornerUploadUrl(upload), created: true };
  const current = item.build?.status === "approved" ? item.build : null;
  const existing = name === "photo" ? current?.photoUrl : current?.mockupUrl;
  if (existing) return { url: existing, created: false };
  const source = sourceObject(
    name === "photo"
      ? item.customization.cornerPhotoRef ?? item.customization.customerPhotoUrl
      : item.customization.cornerMockupUrl ?? item.customization.thumbnailUrl
  );
  if (!source) return null;
  return { url: await publishCornerAsset(item.itemId, name, source), created: true };
}

const uploadPath = z
  .string()
  .refine(isCornerUploadPath, "Invalid upload")
  .optional();

export const createCornerUploadAction = adminAction(
  z.object({ extension: z.enum(["jpg", "png", "webp"]) }),
  async ({ extension }) => ok(await createCornerUpload(extension), "Upload ready")
);

export const approveCornerBuildAction = adminAction(
  z.object({
    itemId: z.uuid(),
    firstName: z.string().trim().min(1, "Enter a first name").max(40),
    carLabel: z.string().trim().min(1, "Enter the car").max(40),
    featured: z.boolean(),
    photoUpload: uploadPath,
    mockupUpload: uploadPath,
  }),
  async ({ itemId, firstName, carLabel, featured, photoUpload, mockupUpload }, { user }) => {
    const item = await getCornerItemForReview(itemId);
    if (!item) return fail("This item is not opted in to Customer's Corner or isn't paid.");

    const photo = await resolveAsset(item, "photo", photoUpload);
    if (!photo) return fail("This order has no car photo. Upload one.");
    const mockup = await resolveAsset(item, "mockup", mockupUpload);
    if (!mockup) {
      if (photo.created) await removeCornerAssets([photo.url]);
      return fail("This order has no finished mockup. Upload one.");
    }

    const error = await saveCornerBuild(itemId, {
      status: "approved",
      featured,
      firstName: firstName.split(/\s+/)[0],
      carLabel: carLabel.toUpperCase(),
      photoUrl: photo.url,
      mockupUrl: mockup.url,
      reviewedBy: user.id,
    });
    if (error) {
      await removeCornerAssets([photo.created ? photo.url : null, mockup.created ? mockup.url : null]);
      return fail(error);
    }

    const previous = item.build;
    if (previous) {
      await removeCornerAssets([
        previous.photoUrl !== photo.url ? previous.photoUrl : null,
        previous.mockupUrl !== mockup.url ? previous.mockupUrl : null,
      ]);
    }
    revalidateCorner();
    return ok(undefined, featured ? "Build approved and featured" : "Build approved");
  }
);

export const rejectCornerBuildAction = adminAction(
  z.object({ itemId: z.uuid() }),
  async ({ itemId }, { user }) => {
    const item = await getCornerItemForReview(itemId);
    if (!item) return fail("Item not found.");
    const error = await saveCornerBuild(itemId, {
      status: "rejected",
      featured: false,
      firstName: item.build?.firstName ?? null,
      carLabel: item.build?.carLabel ?? null,
      photoUrl: null,
      mockupUrl: null,
      reviewedBy: user.id,
    });
    if (error) return fail(error);
    await removeCornerAssets([item.build?.photoUrl, item.build?.mockupUrl]);
    revalidateCorner();
    return ok(undefined, item.build?.status === "approved" ? "Build unpublished" : "Build rejected");
  }
);

export const setCornerFeaturedAction = adminAction(
  z.object({ itemId: z.uuid(), featured: z.boolean() }),
  async ({ itemId, featured }) => {
    const error = await setCornerBuildFeatured(itemId, featured);
    if (error) return fail(error);
    revalidateCorner();
    return ok(undefined, featured ? "Featured on the homepage" : "Removed from the homepage");
  }
);
