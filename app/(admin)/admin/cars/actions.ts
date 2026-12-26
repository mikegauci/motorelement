"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { adminAction, fail, ok } from "@/lib/admin/action";
import { CARS_PATH, carDraftSchema, carPath, publishProblems } from "@/lib/cars/model";
import { CARS_TAG } from "@/lib/cars/promoted";
import { deleteDraftCar, getAdminCar, insertCar, reorderCars, updateCar } from "@/lib/cars/queries";
import {
  CarImageError,
  copyFromCarLibrary,
  createCarPageUpload,
  isCarPageUploadPath,
  removeUnusedCarImages,
  saveCarPageUpload,
} from "@/lib/cars/storage";

const PATHNAME = "/admin/cars";

function refresh(...slugs: string[]) {
  updateTag(CARS_TAG);
  for (const path of [PATHNAME, CARS_PATH, "/sitemap.xml", "/llms.txt", "/llms-full.txt", ...slugs.map(carPath)]) {
    revalidatePath(path);
  }
}

async function imageResult<T>(save: () => Promise<T>) {
  try {
    return ok(await save(), "Image added. Save to keep it.");
  } catch (error) {
    if (error instanceof CarImageError) return fail(error.message);
    console.error("[cars] image failed", error);
    return fail("That image could not be processed. Try another file.");
  }
}

export const createCarPageUploadAction = adminAction(
  "createCarPageUpload",
  z.object({ extension: z.enum(["jpg", "png", "webp"]) }),
  async ({ extension }) => ok(await createCarPageUpload(extension), "Upload ready")
);

export const saveCarPageUploadAction = adminAction(
  "saveCarPageUpload",
  z.object({ uploadPath: z.string().refine(isCarPageUploadPath, "Invalid upload"), cutout: z.boolean() }),
  ({ uploadPath, cutout }) => imageResult(() => saveCarPageUpload(uploadPath, cutout))
);

export const copyCarLibraryPhotoAction = adminAction(
  "copyCarLibraryPhoto",
  z.object({ photoId: z.uuid() }),
  ({ photoId }) => imageResult(() => copyFromCarLibrary(photoId))
);

export const createCarAction = adminAction("createCar", carDraftSchema, async (car) => {
  const { saved, error } = await insertCar(car);
  if (!saved) return fail(error);
  refresh();
  return ok(saved, "Draft saved");
});

export const saveCarAction = adminAction(
  "saveCar",
  carDraftSchema.extend({ id: z.uuid(), version: z.string().min(1), published: z.boolean() }),
  async ({ id, version, published, ...car }) => {
    const current = await getAdminCar(id);
    if (!current) return fail("Car not found.");
    if (published) {
      const problems = publishProblems(car);
      if (problems.length > 0) return fail(`This car isn't ready to be public. ${problems.join(". ")}.`);
      if (current.published_at && current.slug !== car.slug) {
        return fail("Unpublish this car before you change its address.");
      }
    }
    const { saved, error } = await updateCar(id, version, {
      ...car,
      published_at: published ? (current.published_at ?? new Date().toISOString()) : null,
    });
    if (!saved) return fail(error);
    await removeUnusedCarImages(current, car);
    refresh(current.slug, car.slug);
    if (published === !!current.published_at) return ok(saved, published ? "Published page updated" : "Draft saved");
    return ok(saved, published ? "Car published" : "Car unpublished");
  }
);

export const deleteCarAction = adminAction("deleteCar", z.object({ id: z.uuid() }), async ({ id }) => {
  const car = await deleteDraftCar(id);
  if (!car) return fail("Only an unpublished car can be deleted.");
  await removeUnusedCarImages(car);
  refresh();
  return ok(undefined, "Draft deleted");
});

export const reorderCarsAction = adminAction(
  "reorderCars",
  z.object({ ids: z.array(z.uuid()).min(1).max(500) }),
  async ({ ids }) => {
    const error = await reorderCars(ids);
    if (error) return fail("Could not save the order.");
    refresh();
    return ok(undefined, "Order saved");
  }
);
