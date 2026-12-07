"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminFormAction, fail, ok } from "@/lib/admin/action";
import { updateCustomerName } from "@/lib/supabase/queries/customers";

const schema = z.object({
  id: z.uuid(),
  name: z
    .string()
    .trim()
    .min(1, "Name is required.")
    .max(120, "Keep it under 120 characters."),
});

export const updateCustomerAction = adminFormAction(schema, async ({ id, name }) => {
  const { error } = await updateCustomerName(id, name);
  if (error) return fail(error);
  revalidatePath("/admin/customers");
  return ok(undefined, "Customer updated");
});
