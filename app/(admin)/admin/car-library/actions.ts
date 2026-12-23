"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction, fail, ok } from "@/lib/admin/action";
import { CAR_PHOTO_ANGLES, CAR_PHOTO_PERMISSIONS } from "@/lib/carLibrary/options";
import {
  carThumbPath,
  createCarUpload,
  isCarUploadPath,
  processCarUpload,
  removeCarFiles,
} from "@/lib/carLibrary/storage";
import {
  deleteCarPhoto,
  insertCarPhoto,
  updateCarPhoto,
} from "@/lib/supabase/queries/carLibrary";

const PATHNAME = "/admin/car-library";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer`)
    .transform((value) => value || null);

function titleFromFilename(filename: string) {
  const title = filename
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .trim()
    .slice(0, 120);
  return title || "Untitled car";
}

export const createCarUploadAction = adminAction(
  "createCarUpload",
  z.object({ extension: z.enum(["jpg", "png", "webp"]) }),
  async ({ extension }) => ok(await createCarUpload(extension), "Upload ready")
);

export const addCarPhotoAction = adminAction(
  "addCarPhoto",
  z.object({
    uploadPath: z.string().refine(isCarUploadPath, "Invalid upload"),
    filename: z.string().trim().min(1).max(255),
  }),
  async ({ uploadPath, filename }) => {
    try {
      const photo = await processCarUpload(uploadPath);
      const error = await insertCarPhoto({
        id: photo.id,
        storage_path: photo.storagePath,
        original_filename: filename,
        title: titleFromFilename(filename),
        width: photo.width,
        height: photo.height,
        bytes: photo.bytes,
      });
      if (error) {
        await removeCarFiles([photo.storagePath, carThumbPath(photo.id)]);
        return fail(error);
      }
    } catch (error) {
      console.error("[car-library] processing failed", error);
      return fail("That image could not be processed. Try another file.");
    } finally {
      await removeCarFiles([uploadPath]);
    }
    revalidatePath(PATHNAME);
    return ok(undefined, "Photo added");
  }
);

export const updateCarPhotoAction = adminAction(
  "updateCarPhoto",
  z.object({
    id: z.uuid(),
    title: z.string().trim().min(1, "Enter a title").max(120, "Use 120 characters or fewer"),
    make: optionalText(60),
    model: optionalText(80),
    year: optionalText(20),
    color: optionalText(40),
    angle: z
      .enum(["", ...CAR_PHOTO_ANGLES.map((angle) => angle.value)])
      .transform((value) => value || null),
    permission: z.enum(CAR_PHOTO_PERMISSIONS.map((permission) => permission.value)),
    hasWatermark: z.boolean(),
    hasVisiblePlate: z.boolean(),
    notes: optionalText(1000),
  }),
  async ({ id, hasWatermark, hasVisiblePlate, ...details }) => {
    const error = await updateCarPhoto(id, {
      ...details,
      has_watermark: hasWatermark,
      has_visible_plate: hasVisiblePlate,
    });
    if (error) return fail(error);
    revalidatePath(PATHNAME);
    return ok(undefined, "Photo saved");
  }
);

export const deleteCarPhotoAction = adminAction(
  "deleteCarPhoto",
  z.object({ id: z.uuid() }),
  async ({ id }) => {
    const storagePath = await deleteCarPhoto(id);
    if (!storagePath) return fail("Photo not found.");
    await removeCarFiles([storagePath, carThumbPath(id)]);
    revalidatePath(PATHNAME);
    return ok(undefined, "Photo deleted");
  }
);
