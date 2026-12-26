"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { adminFormAction, fail, ok } from "@/lib/admin/action";
import { CREATOR_DECISIONS, decideCreator } from "@/lib/creators/decide";
import { CREATORS_TAG, setCreatorsEnabled } from "@/lib/creators/settings";

const PATHNAME = "/admin/creators";

export const setCreatorsAction = adminFormAction(
  "setCreatorsEnabled",
  z.object({ enabled: z.enum(["true", "false"]).transform((value) => value === "true") }),
  async ({ enabled }, { user }) => {
    await setCreatorsEnabled(enabled, user.email ?? user.id);
    updateTag(CREATORS_TAG);
    revalidatePath(PATHNAME);
    return ok(undefined, enabled ? "The creator programme is on" : "The creator programme is off");
  }
);

export const decideCreatorAction = adminFormAction(
  "decideCreator",
  z.object({ id: z.uuid(), decision: z.enum(CREATOR_DECISIONS) }),
  async ({ id, decision }, { user }) => {
    const outcome = await decideCreator(id, decision, user.email ?? user.id);
    revalidatePath(PATHNAME);
    return outcome.ok ? ok(undefined, outcome.message) : fail(outcome.message);
  }
);
