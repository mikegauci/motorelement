"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminFormAction, fail, ok } from "@/lib/admin/action";
import { removeSharedDesignAsStaff } from "@/lib/sharedDesigns/designs";
import { setSharingEnabled } from "@/lib/sharedDesigns/settings";

const PATHNAME = "/admin/shared-designs";

export const setSharingAction = adminFormAction(
  "setSharing",
  z.object({ enabled: z.enum(["true", "false"]).transform((value) => value === "true") }),
  async ({ enabled }, { user }) => {
    await setSharingEnabled(enabled, user.email ?? user.id);
    revalidatePath(PATHNAME);
    return ok(undefined, enabled ? "Sharing is on" : "Sharing is off");
  }
);

export const removeSharedDesignAction = adminFormAction(
  "removeSharedDesign",
  z.object({ id: z.uuid() }),
  async ({ id }) => {
    if (!(await removeSharedDesignAsStaff(id))) return fail("This link is already removed.");
    revalidatePath(PATHNAME);
    return ok(undefined, "Link and picture removed");
  }
);
