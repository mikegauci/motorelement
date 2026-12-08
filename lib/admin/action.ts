import type { User } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/admin";
import { isAdminUser } from "@/lib/auth/roles";

export type FieldErrors = Record<string, string[] | undefined>;

export type ActionResult<T = undefined> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; fieldErrors?: FieldErrors };

export type FormState = ActionResult<unknown> | null;

type Handler<S extends z.ZodType, T> = (
  input: z.output<S>,
  context: { user: User }
) => Promise<ActionResult<T>>;

async function run<S extends z.ZodType, T>(
  schema: S,
  raw: unknown,
  handler: Handler<S, T>
): Promise<ActionResult<T>> {
  const user = await getSessionUser();
  if (!user || !isAdminUser(user)) {
    return { ok: false, error: "You are not allowed to do that." };
  }

  const parsed = await schema.safeParseAsync(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors as FieldErrors,
    };
  }

  try {
    return await handler(parsed.data, { user });
  } catch (error) {
    console.error("[admin action]", error);
    return { ok: false, error: "Something went wrong. Try again." };
  }
}

export function adminAction<S extends z.ZodType, T = undefined>(
  schema: S,
  handler: Handler<S, T>
) {
  return async (input: z.input<S>) => run(schema, input, handler);
}

export function adminFormAction<S extends z.ZodType, T = undefined>(
  schema: S,
  handler: Handler<S, T>
) {
  return async (_previous: FormState, formData: FormData) =>
    run(schema, Object.fromEntries(formData), handler);
}

export function ok<T>(data: T, message?: string): ActionResult<T> {
  return { ok: true, data, message };
}

export function fail(error: string, fieldErrors?: FieldErrors): ActionResult<never> {
  return { ok: false, error, fieldErrors };
}
