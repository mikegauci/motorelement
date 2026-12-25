import { z } from "zod";
import { HOLIDAYS, MAX_DATES_PER_REQUEST, MAX_LABEL_LENGTH, PERSONAL_OCCASIONS } from "./dates";

const LABEL_PATTERN = /^[\p{L}\p{M}\p{N} .,'’&()!+-]+$/u;
const LINK_PATTERN = /\.\S|www/i;

const label = z
  .string()
  .trim()
  .max(MAX_LABEL_LENGTH, `Keep the name under ${MAX_LABEL_LENGTH} characters.`)
  .refine((value) => !value || (LABEL_PATTERN.test(value) && !LINK_PATTERN.test(value)), "Use letters and numbers only, with no links.")
  .transform((value) => value || null);

const holiday = z
  .object({ occasion: z.enum(HOLIDAYS) })
  .transform(({ occasion }) => ({ occasion, month: null, day: null, label: null }));

const personal = z
  .object({
    occasion: z.enum(PERSONAL_OCCASIONS),
    month: z.int("Pick a month.").min(1, "Pick a month.").max(12, "Pick a month."),
    day: z.int("Pick a day.").min(1, "Pick a day.").max(31, "Pick a day."),
    label,
  })
  .refine(({ month, day }) => day <= new Date(Date.UTC(2000, month, 0)).getUTCDate(), "That day isn't in that month.")
  .refine((date) => date.occasion !== "other" || date.label, "Give this date a name.");

export const reminderDateSchema = z.union([holiday, personal]);

export const signUpSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address.")),
  dates: z
    .array(reminderDateSchema)
    .min(1, "Pick at least one date.")
    .max(MAX_DATES_PER_REQUEST, `Add up to ${MAX_DATES_PER_REQUEST} dates at a time.`),
});

export function firstIssue(error: z.ZodError): string {
  const [issue] = error.issues;
  const nested = issue?.code === "invalid_union" ? issue.errors.flat() : [];
  const useful = [...nested].reverse().find((entry) => entry.path[0] !== "occasion");
  return useful?.message ?? issue?.message ?? "Check the form and try again.";
}
