import { z } from "zod";
import { isStripeTestMode } from "@/lib/stripe/client";
import { isStripeCodeTaken } from "@/lib/stripe/creatorCode";
import { requireServiceClient } from "@/lib/supabase/storage";
import { creatorCodeProblem } from "./codes";
import { isPayableCountry } from "./countries";
import { alertCreatorApplication, sendCreatorStatusEmail } from "./emails";

const email = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email."));

function handle(site: string, pattern: RegExp) {
  return z
    .string()
    .max(200)
    .default("")
    .transform((value) =>
      value
        .trim()
        .toLowerCase()
        .replace(new RegExp(`^(https?://)?(www\\.|m\\.)?${site}\\.com/`), "")
        .replace(/[/?#].*$/, "")
        .replace(/^@/, "")
    )
    .refine((value) => value === "" || pattern.test(value), "Enter your handle, such as @yourname.")
    .transform((value) => value || null);
}

export const applicationSchema = z
  .object({
    name: z.string().trim().min(1, "Enter your name.").max(100),
    email,
    country: z.string("Choose your country.").refine(isPayableCountry, "Choose your country."),
    instagram: handle("instagram", /^[a-z0-9._]{1,30}$/),
    tiktok: handle("tiktok", /^[a-z0-9._]{2,24}$/),
    paypalEmail: email,
    code: z
      .string()
      .trim()
      .toUpperCase()
      .superRefine((code, context) => {
        const problem = creatorCodeProblem(code);
        if (problem) context.addIssue({ code: "custom", message: problem });
      }),
    agree: z.literal(true, "Please confirm to continue."),
  })
  .refine((input) => input.instagram || input.tiktok, {
    path: ["instagram"],
    message: "Add your Instagram or TikTok.",
    when: ({ value }) => typeof value === "object" && value !== null,
  });

type Application = z.output<typeof applicationSchema>;
type Refusal = { field: "email" | "code"; message: string };

const CODE_TAKEN: Refusal = { field: "code", message: "That code is taken. Try another." };
const ALREADY_APPLIED: Refusal = {
  field: "email",
  message: "We already have an application from this email. Contact us if you need to change it.",
};

export async function submitApplication(input: Application): Promise<Refusal | null> {
  if (await isStripeCodeTaken(input.code)) return CODE_TAKEN;
  const { data: creator, error } = await requireServiceClient()
    .from("creators")
    .insert({
      name: input.name,
      email: input.email,
      country: input.country,
      instagram: input.instagram,
      tiktok: input.tiktok,
      paypal_email: input.paypalEmail,
      code: input.code,
      test_mode: isStripeTestMode(),
    })
    .select("*")
    .single();
  if (error) {
    if (error.message.includes("creators_open_code")) return CODE_TAKEN;
    if (error.message.includes("creators_open_email")) return ALREADY_APPLIED;
    throw new Error(`Creator application: ${error.message}`);
  }
  await Promise.all([sendCreatorStatusEmail(creator), alertCreatorApplication(creator)]);
  return null;
}
