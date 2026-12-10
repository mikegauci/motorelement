"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction, adminFormAction, fail, ok } from "@/lib/admin/action";
import {
  createProduct,
  getProductForAdmin,
  setProductActive,
  setProductThumbnail,
  updateProduct,
} from "@/lib/supabase/queries/products";
import {
  addProductImage,
  deletePrintArea,
  deleteProductImage,
  getAdminVariants,
  reorderProductImages,
  savePrintArea,
  updateVariant,
} from "@/lib/supabase/queries/catalog";
import { syncProductFromPrintify, type SyncSummary } from "@/lib/printify/sync";
import { buildPublicUrl } from "@/lib/supabase/storage";
import { PRODUCT_IMAGES_BUCKET, productImagePathPrefix } from "@/lib/products/images";
import { PRODUCT_TYPES, PRODUCT_VISIBILITIES, type Product } from "@/types/product";
import { createDropFromProduct, getAdminDrop, saveDrop } from "@/lib/supabase/queries/drops";
import { BACKGROUND_PRESETS } from "@/components/shop/customizer/constants";

function revalidateCatalog(product?: Pick<Product, "id" | "slug">) {
  revalidatePath("/admin/products");
  revalidatePath("/admin/studio");
  revalidatePath("/");
  revalidatePath("/products");
  if (product) {
    revalidatePath(`/admin/products/${product.id}`);
    revalidatePath(`/product/${product.slug}`);
  }
}

function describeSync(summary: SyncSummary) {
  const parts = [`${summary.updated} updated`, `${summary.added} added`];
  if (summary.removed) parts.push(`${summary.removed} gone from Printify`);
  if (summary.skipped) parts.push(`${summary.skipped} skipped (duplicate options)`);
  return `Synced: ${parts.join(", ")}`;
}

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Slug is required.")
  .max(80, "Keep it under 80 characters.")
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes.");

const nameSchema = z
  .string()
  .trim()
  .min(1, "Name is required.")
  .max(120, "Keep it under 120 characters.");

export const setProductActiveAction = adminAction(
  z.object({ id: z.uuid(), active: z.boolean() }),
  async ({ id, active }) => {
    const { data, error } = await setProductActive(id, active);
    if (error || !data) return fail(error ?? "Product not found.");
    revalidateCatalog(data);
    return ok(
      { active: data.active },
      `${data.name} ${data.active ? "activated" : "deactivated"}`
    );
  }
);

export const createProductAction = adminFormAction(
  z.object({
    name: nameSchema,
    slug: slugSchema,
    type: z.enum(PRODUCT_TYPES),
    printifyProductId: z
      .string()
      .trim()
      .regex(/^[a-f0-9]{24}$/i, "Paste the 24-character Printify product ID."),
  }),
  async (input) => {
    const { data: product, error } = await createProduct(input);
    if (error || !product) {
      return fail(
        error ?? "Could not create the product.",
        error?.includes("slug") ? { slug: [error] } : undefined
      );
    }
    revalidateCatalog(product);
    try {
      const summary = await syncProductFromPrintify(product, []);
      return ok({ id: product.id }, `${product.name} created. ${describeSync(summary)}`);
    } catch (syncError) {
      console.error("[admin products] initial sync failed", syncError);
      return ok(
        { id: product.id },
        `${product.name} created, but the Printify sync failed. Try Sync again.`
      );
    }
  }
);

export const updateProductAction = adminFormAction(
  z.object({
    id: z.uuid(),
    name: nameSchema,
    slug: slugSchema,
    type: z.enum(PRODUCT_TYPES),
    visibility: z.enum(PRODUCT_VISIBILITIES),
    description: z
      .string()
      .trim()
      .max(2000, "Keep it under 2000 characters.")
      .transform((value) => value || null),
    sortOrder: z.coerce.number().int("Whole numbers only.").min(0).max(1000),
  }),
  async ({ id, ...input }) => {
    const { data: before } = await getProductForAdmin(id);
    const { data, error } = await updateProduct(id, input);
    if (error || !data) {
      return fail(
        error ?? "Product not found.",
        error?.includes("slug") ? { slug: [error] } : undefined
      );
    }
    revalidateCatalog(data);
    if (before && before.slug !== data.slug) revalidatePath(`/product/${before.slug}`);
    return ok(undefined, `${data.name} saved`);
  }
);

export const syncProductAction = adminAction(
  z.object({ id: z.uuid() }),
  async ({ id }) => {
    const { data: product, error } = await getProductForAdmin(id);
    if (error || !product) return fail(error ?? "Product not found.");
    const { data: variants, error: variantsError } = await getAdminVariants(id);
    if (variantsError) return fail(variantsError);
    try {
      const summary = await syncProductFromPrintify(product, variants ?? []);
      revalidateCatalog(product);
      return ok(summary, describeSync(summary));
    } catch (syncError) {
      console.error("[admin products] sync failed", syncError);
      return fail("Printify sync failed. Check the Printify product ID and try again.");
    }
  }
);

export const saveVariantsAction = adminAction(
  z.object({
    productId: z.uuid(),
    changes: z
      .array(
        z.object({
          id: z.uuid(),
          price: z.number().int().min(100).max(100000),
          enabled: z.boolean(),
        })
      )
      .min(1)
      .max(500),
  }),
  async ({ productId, changes }) => {
    const { data: product } = await getProductForAdmin(productId);
    const { data: variants } = await getAdminVariants(productId);
    const owned = new Set((variants ?? []).map((variant) => variant.id));
    if (changes.some((change) => !owned.has(change.id))) {
      return fail("Some variants do not belong to this product.");
    }
    for (const change of changes) {
      const { error } = await updateVariant(change.id, change);
      if (error) return fail(error);
    }
    revalidateCatalog(product ?? undefined);
    return ok(undefined, `${changes.length} variant${changes.length === 1 ? "" : "s"} saved`);
  }
);

export const addProductImageAction = adminAction(
  z.object({
    productId: z.uuid(),
    storagePath: z.string().min(1).max(300),
    alt: z.string().trim().max(200),
  }),
  async ({ productId, storagePath, alt }) => {
    const prefix = productImagePathPrefix(productId);
    if (!storagePath.startsWith(prefix) || storagePath.includes("..")) {
      return fail("Invalid upload path.");
    }
    const { data: product } = await getProductForAdmin(productId);
    if (!product) return fail("Product not found.");
    const { data, error } = await addProductImage({
      productId,
      storagePath,
      url: buildPublicUrl(PRODUCT_IMAGES_BUCKET, storagePath),
      alt: alt || product.name,
    });
    if (error || !data) return fail(error ?? "Could not save the image.");
    revalidateCatalog(product);
    return ok(undefined, "Image added");
  }
);

export const deleteProductImageAction = adminAction(
  z.object({ id: z.uuid(), productId: z.uuid() }),
  async ({ id, productId }) => {
    const { data: product } = await getProductForAdmin(productId);
    const { data, error } = await deleteProductImage(id);
    if (error || !data) return fail(error ?? "Image not found.");
    if (product?.thumbnailUrl === data.url) await setProductThumbnail(productId, null);
    revalidateCatalog(product ?? undefined);
    return ok(undefined, "Image removed");
  }
);

export const reorderProductImagesAction = adminAction(
  z.object({ productId: z.uuid(), orderedIds: z.array(z.uuid()).min(1).max(100) }),
  async ({ productId, orderedIds }) => {
    const { data: product } = await getProductForAdmin(productId);
    const { error } = await reorderProductImages(productId, orderedIds);
    if (error) return fail(error);
    revalidateCatalog(product ?? undefined);
    return ok(undefined, "Order saved");
  }
);

export const setProductThumbnailAction = adminAction(
  z.object({ productId: z.uuid(), url: z.string().max(1000) }),
  async ({ productId, url }) => {
    const { data, error } = await setProductThumbnail(productId, url || null);
    if (error || !data) return fail(error ?? "Product not found.");
    revalidateCatalog(data);
    return ok(undefined, "Thumbnail updated");
  }
);

const placementNumber = (min: number, max: number) =>
  z.coerce.number().min(min, `Min ${min}.`).max(max, `Max ${max}.`);

export const savePrintAreaAction = adminFormAction(
  z.object({
    id: z.union([z.uuid(), z.literal("")]).transform((value) => value || undefined),
    productId: z.uuid(),
    position: z.enum(["front", "back"]),
    color: z
      .string()
      .trim()
      .max(60)
      .transform((value) => value || null),
    x: placementNumber(0, 1),
    y: placementNumber(0, 1),
    scale: placementNumber(0.01, 2),
    angle: placementNumber(-360, 360),
  }),
  async (input) => {
    const { data, error } = await savePrintArea(input);
    if (error || !data) return fail(error ?? "Could not save the placement.");
    revalidatePath(`/admin/products/${input.productId}`);
    return ok(undefined, "Placement saved");
  }
);

export const deletePrintAreaAction = adminAction(
  z.object({ id: z.uuid(), productId: z.uuid() }),
  async ({ id, productId }) => {
    const { error } = await deletePrintArea(id);
    if (error) return fail(error);
    revalidatePath(`/admin/products/${productId}`);
    return ok(undefined, "Placement removed — Printify default applies");
  }
);

const dropFields = {
  availableFrom: z.iso.datetime({ offset: true, message: "Pick a start date and time." }),
  availableUntil: z.iso.datetime({ offset: true, message: "Pick an end date and time." }),
  stockCap: z
    .string()
    .trim()
    .transform((value, ctx) => {
      if (!value) return null;
      const cap = Number(value);
      if (!Number.isInteger(cap) || cap < 1 || cap > 100000) {
        ctx.addIssue({ code: "custom", message: "Whole number from 1, or leave empty." });
        return z.NEVER;
      }
      return cap;
    }),
  backgroundUrl: z.string().trim().min(1, "Choose a background.").max(1000),
  backgroundLabel: z.string().trim().max(80, "Keep it under 80 characters."),
};

function dropWindowError(input: { availableFrom: string; availableUntil: string }) {
  return Date.parse(input.availableUntil) > Date.parse(input.availableFrom)
    ? null
    : fail("The drop must end after it starts.", { availableUntil: ["End after the start."] });
}

function isAllowedDropBackground(url: string, productId: string | null) {
  if (BACKGROUND_PRESETS.some((preset) => preset.src === url)) return true;
  if (!productId) return false;
  const prefix = buildPublicUrl(PRODUCT_IMAGES_BUCKET, productImagePathPrefix(productId));
  return url.startsWith(prefix) && !url.includes("..");
}

function presetLabel(url: string) {
  return BACKGROUND_PRESETS.find((preset) => preset.src === url)?.name ?? "";
}

export const createDropAction = adminFormAction(
  z.object({ sourceId: z.uuid(), name: nameSchema, slug: slugSchema, ...dropFields }),
  async ({ sourceId, ...input }) => {
    const windowError = dropWindowError(input);
    if (windowError) return windowError;
    if (!isAllowedDropBackground(input.backgroundUrl, null)) {
      return fail("Choose one of the presets.", { backgroundUrl: ["Choose a preset."] });
    }
    const { data: source, error: sourceError } = await getProductForAdmin(sourceId);
    if (sourceError || !source) return fail(sourceError ?? "Product not found.");
    const { data: existing } = await getAdminDrop(sourceId);
    if (existing) return fail("This product is already a drop. Create drops from a regular product.");

    const { data: product, error } = await createDropFromProduct({
      source,
      ...input,
      backgroundLabel: input.backgroundLabel || presetLabel(input.backgroundUrl),
    });
    if (error || !product) {
      return fail(
        error ?? "Could not create the drop.",
        error?.includes("slug") ? { slug: [error] } : undefined
      );
    }
    revalidateCatalog(product);
    return ok({ id: product.id }, `${product.name} created as a hidden, inactive drop`);
  }
);

export const saveDropAction = adminFormAction(
  z.object({ productId: z.uuid(), ...dropFields }),
  async (input) => {
    const windowError = dropWindowError(input);
    if (windowError) return windowError;
    if (!isAllowedDropBackground(input.backgroundUrl, input.productId)) {
      return fail("Choose a preset or upload a background.", {
        backgroundUrl: ["Choose a preset or upload a background."],
      });
    }
    const { data, error } = await saveDrop({
      ...input,
      backgroundLabel: input.backgroundLabel || presetLabel(input.backgroundUrl),
    });
    if (error || !data) return fail(error ?? "Drop not found.");
    const { data: product } = await getProductForAdmin(input.productId);
    revalidateCatalog(product ?? undefined);
    return ok(undefined, "Drop saved");
  }
);
