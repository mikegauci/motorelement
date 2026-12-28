"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { adminAction, adminFormAction, fail, ok, type ActionResult, type FormState } from "@/lib/admin/action";
import { approveFee, rejectFee } from "@/lib/customersCorner/listingFees";
import { ListingArtworkError } from "@/lib/customersCorner/artwork";
import { listingDetailsSchema } from "@/lib/customersCorner/details";
import {
  createListing,
  ListingError,
  restoreListing,
  setGoogleShopping,
  takeDownListing,
  updateListing,
} from "@/lib/customersCorner/listings";
import { CORNER_ADMIN_PATH } from "@/lib/customersCorner/path";
import { CORNER_TAG, setCornerEnabled } from "@/lib/customersCorner/settings";

function refresh() {
  revalidatePath(CORNER_ADMIN_PATH, "layout");
}

async function attempt(work: () => Promise<void>, message: string): Promise<ActionResult> {
  try {
    await work();
  } catch (error) {
    if (error instanceof ListingError || error instanceof ListingArtworkError) return fail(error.message);
    throw error;
  }
  refresh();
  return ok(undefined, message);
}

export const setCustomersCornerAction = adminFormAction(
  "setCustomersCorner",
  z.object({ enabled: z.enum(["true", "false"]).transform((value) => value === "true") }),
  async ({ enabled }, { user }) => {
    await setCornerEnabled(enabled, user.email ?? user.id);
    updateTag(CORNER_TAG);
    revalidatePath("/", "layout");
    return ok(undefined, enabled ? "Customer's Corner shop is on" : "Customer's Corner shop is off");
  }
);

const createAction = adminAction(
  "createCornerListing",
  listingDetailsSchema.extend({
    item_id: z.uuid(),
    owner_agreed: z.literal("on", { error: "Confirm that the owner agreed" }),
  }),
  async ({ item_id: itemId, brand, model, year, first_name, instagram, product_types }) => {
    const details = { brand, model, year, first_name, instagram, product_types };
    let id = "";
    const result = await attempt(async () => {
      ({ id } = await createListing(itemId, details, { listedBy: "staff" }));
    }, "Design listed");
    return result.ok ? ok({ id }, "Design listed") : result;
  }
);

const updateAction = adminAction("updateCornerListing", listingDetailsSchema.extend({ id: z.uuid() }), ({ id, ...details }) =>
  attempt(() => updateListing(id, details), "Listing saved")
);

const approveAction = adminAction(
  "approveCornerListingFee",
  listingDetailsSchema.omit({ product_types: true }).extend({ id: z.uuid() }),
  async ({ id, ...details }) => {
    let listing = "";
    const result = await attempt(async () => {
      listing = await approveFee(id, details);
    }, "Design listed");
    return result.ok ? ok({ id: listing }, "Design listed") : result;
  }
);

function readForm(form: FormData) {
  return { ...Object.fromEntries(form), product_types: form.getAll("product_types") } as never;
}

export async function createListingAction(_previous: FormState, form: FormData): Promise<FormState> {
  const result = await createAction(readForm(form));
  if (result.ok) redirect(`${CORNER_ADMIN_PATH}/${result.data.id}`);
  return result;
}

export async function updateListingAction(_previous: FormState, form: FormData): Promise<FormState> {
  return updateAction(readForm(form));
}

export async function approveFeeAction(_previous: FormState, form: FormData): Promise<FormState> {
  const result = await approveAction(readForm(form));
  if (result.ok) redirect(`${CORNER_ADMIN_PATH}/${result.data.id}`);
  return result;
}

const listingId = z.object({ id: z.uuid() });

export const takeDownListingAction = adminAction("takeDownCornerListing", listingId, async ({ id }) => {
  if (!(await takeDownListing(id, "staff"))) return fail("This design is already taken down.");
  refresh();
  return ok(undefined, "Design taken down");
});

export const restoreListingAction = adminAction("restoreCornerListing", listingId, ({ id }) =>
  attempt(() => restoreListing(id), "Design is live again")
);

export const setGoogleShoppingAction = adminAction(
  "setCornerGoogleShopping",
  listingId.extend({ enabled: z.boolean() }),
  ({ id, enabled }) =>
    attempt(() => setGoogleShopping(id, enabled), enabled ? "Ticked for Google Shopping" : "Removed from Google Shopping")
);

export const rejectFeeAction = adminAction("rejectCornerListingFee", listingId, ({ id }) =>
  attempt(() => rejectFee(id), "Turned down. Refund the fee next.")
);
