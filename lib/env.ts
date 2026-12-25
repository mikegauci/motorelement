import { z } from "zod";

const filled = z.string().trim().min(1, "is empty");
const optional = z.string().trim().optional();
const url = filled.pipe(z.url("must be a URL"));
const flag = z.enum(["true", "false"], "must be true or false").optional();

const serverSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: url,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: filled,
  SUPABASE_SERVICE_ROLE_KEY: filled,
  STRIPE_SECRET_KEY: filled.regex(/^(sk|rk)_(test|live)_/, "must be a standard or restricted Stripe test or live key"),
  STRIPE_WEBHOOK_SECRET: filled,
  FAL_API_KEY: filled,
  PRINTIFY_API_KEY: filled,
  PRINTIFY_SHOP_ID: filled,
  RESEND_API_KEY: filled,
  CRON_SECRET: filled,
  MARKETING_UNSUBSCRIBE_SECRET: filled.min(32, "must be at least 32 characters"),

  PRINTIFY_DRY_RUN: flag,
  PRINTIFY_WEBHOOK_SECRET: optional,
  PRINTIFY_ETSY_SHOP_ID: optional,
  PRINTIFY_API_BASE_URL: optional,
  ETSY_API_KEY: optional,
  ETSY_SHARED_SECRET: optional,
  ETSY_SHOP_ID: optional,
  RESEND_SIGNUP_SEGMENT_ID: optional,
  DESIGNER_EMAIL: optional,
  ADMIN_ALERT_EMAIL: optional,
  EMAIL_FROM: optional,
  EMAIL_REPLY_TO: optional,
  CONTACT_EMAIL: optional,
  IP_HASH_SALT: optional,
  MARKETING_POSTAL_ADDRESS: optional,
  SITE_URL: optional,
  NEXT_PUBLIC_SITE_URL: optional,
  NEXT_PUBLIC_GA_MEASUREMENT_ID: optional,
  NEXT_PUBLIC_POSTHOG_KEY: optional,
  NEXT_PUBLIC_POSTHOG_HOST: optional,
  POSTHOG_PERSONAL_API_KEY: optional,
  POSTHOG_PROJECT_ID: optional,
  POSTHOG_API_HOST: optional,
});

type EnvMode = "strict" | "warn";

function envMode(): EnvMode {
  if (process.env.ENV_VALIDATION === "strict") return "strict";
  if (process.env.ENV_VALIDATION === "warn") return "warn";
  return process.env.VERCEL_ENV === "production" ? "strict" : "warn";
}

function withAliases(source: NodeJS.ProcessEnv): Record<string, string | undefined> {
  return {
    ...source,
    SUPABASE_SERVICE_ROLE_KEY: source.SUPABASE_SERVICE_ROLE_KEY || source.SUPABASE_SECRET_KEY,
  };
}

function problems(source: NodeJS.ProcessEnv): string[] {
  const env = withAliases(source);
  const result = serverSchema.safeParse(env);
  const byName = new Map<string, string>();
  if (!result.success) {
    for (const issue of result.error.issues) {
      const name = issue.path.join(".");
      if (byName.has(name)) continue;
      byName.set(name, env[name] === undefined ? `${name} is missing` : `${name} ${issue.message}`);
    }
  }
  const found = Array.from(byName.values());

  if (!!env.TURNSTILE_SECRET_KEY !== !!env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) {
    found.push("Configure both Turnstile keys together");
  }
  if (env.ARTWORK_SIGNING_KEY && env.ARTWORK_SIGNING_KEY.length < 32) found.push("ARTWORK_SIGNING_KEY needs at least 32 characters");
  if (env.GIFT_CARD_SECRET && env.GIFT_CARD_SECRET.trim().length < 32) found.push("GIFT_CARD_SECRET needs at least 32 characters");
  const liveStripe = /^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY?.trim() ?? "");
  if (liveStripe && source.VERCEL_ENV !== "production") {
    found.push("STRIPE_SECRET_KEY is a live key outside Vercel production");
  }
  return found;
}

let checked = false;

export function validateEnv(source: NodeJS.ProcessEnv = process.env): void {
  if (checked) return;
  checked = true;

  const found = problems(source);
  if (found.length === 0) return;

  const mode = envMode();
  const message = [
    `[env] ${found.length} environment variable problem(s):`,
    ...found.map((line) => `  - ${line}`),
    "  See .env.example for the full list.",
  ].join("\n");

  if (mode === "strict") throw new Error(message);
  console.warn(`${message}\n  Continuing because this is not a production deploy.`);
}
