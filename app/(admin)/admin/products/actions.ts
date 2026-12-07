"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAction, fail, ok } from "@/lib/admin/action";
import { setProductActive } from "@/lib/supabase/queries/products";

const schema = z.object({
  id: z.uuid(),
  active: z.boolean(),
});

export const setProductActiveAction = adminAction(schema, async ({ id, active }) => {
  const { data, error } = await setProductActive(id, active);
  if (error || !data) return fail(error ?? "Product not found.");
  revalidatePath("/admin/products");
  revalidatePath("/admin/studio");
  revalidatePath("/");
  revalidatePath("/(shop)/product/[slug]", "page");
  return ok(
    { active: data.active },
    `${data.name} ${data.active ? "activated" : "deactivated"}`
  );
});
