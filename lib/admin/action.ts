import type { User } from "@supabase/supabase-js";
import { z } from "zod";
import { staffSession, audit } from "@/lib/auth/admin";

export type FieldErrors = Record<string, string[] | undefined>;

export type ActionResult<T = undefined> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; fieldErrors?: FieldErrors; reverify?: true };

export type FormState = ActionResult<unknown> | null;

type Handler<S extends z.ZodType, T> = (
  input: z.output<S>,
  context: { user: User }
) => Promise<ActionResult<T>>;

const RECENT_CHECK = new Set([
  "refundOrder",
  "cancelOrder",
  "anonymiseCustomer",
  "issueGiftCard",
  "adjustGiftCard",
  "setGiftCardDisabled",
  "revealGiftCardCode",
  "setGiftCardSales",
  "correctGiftCardRecipient",
  "setReferralsEnabled",
  "decideReferral",
  "setCreatorsEnabled",
  "decideCreator",
  "openCreatorPayout",
  "markCreatorPayoutPaid",
  "cancelCreatorPayout",
  "cancelCreatorCommission",
  "requestCreatorPaypal",
  "eraseCreator",
  "markOrderDelivered",
  "setGiftReminders",
  "eraseGiftReminders",
  "setSharing",
  "setCustomersCorner",
]);

async function run<S extends z.ZodType, T>(
  name: string,
  schema: S,
  raw: unknown,
  handler: Handler<S, T>
): Promise<ActionResult<T>> {
  const session = await staffSession();
  if (!session) {
    return { ok: false, error: "You are not allowed to do that." };
  }

  const { user } = session;
  if (RECENT_CHECK.has(name) && !session.recent) {
    return { ok: false, error: "Enter a new authenticator code to continue.", reverify: true };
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
    const result = await handler(parsed.data, { user });
    const data = parsed.data as Record<string, unknown>;
    const id = data?.orderId ?? data?.customerId ?? data?.productId ?? data?.id;
    await audit(user.id, name, z.uuid().safeParse(id).data, result.ok);
    return result;
  } catch (error) {
    await audit(user.id, name, undefined, false);
    console.error("[admin action]", error);
    return { ok: false, error: "Something went wrong. Try again." };
  }
}

export function adminAction<S extends z.ZodType, T = undefined>(
  name: string,
  schema: S,
  handler: Handler<S, T>
) {
  return async (input: z.input<S>) => run(name, schema, input, handler);
}

export function adminFormAction<S extends z.ZodType, T = undefined>(
  name: string,
  schema: S,
  handler: Handler<S, T>
) {
  return async (_previous: FormState, formData: FormData) =>
    run(name, schema, Object.fromEntries(formData), handler);
}

export function ok<T>(data: T, message?: string): ActionResult<T> {
  return { ok: true, data, message };
}

export function fail(error: string, fieldErrors?: FieldErrors): ActionResult<never> {
  return { ok: false, error, fieldErrors };
}
