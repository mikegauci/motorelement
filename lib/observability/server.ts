import { PostHog } from "posthog-node";
import { scrubError, scrubValue } from "./scrub";

type ErrorArea =
  | "generate"
  | "checkout"
  | "stripe_webhook"
  | "printify_webhook"
  | "printify_submit"
  | "resend"
  | "marketing_cron"
  | "gift_cards"
  | "referrals"
  | "creators"
  | "gift_reminders"
  | "shared_designs"
  | "customers_corner"
  | "order_costs"
  | "weekly_summary"
  | "etsy_reviews"
  | "route";

type ErrorContext = Record<string, string | number | boolean | null | undefined>;

const DEFAULT_HOST = "https://us.i.posthog.com";

let client: PostHog | null | undefined;

function getClient(): PostHog | null {
  if (client !== undefined) return client;
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  client = key
    ? new PostHog(key, {
        host: process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || DEFAULT_HOST,
        flushAt: 1,
        flushInterval: 0,
        disableGeoip: true,
        beforeSend: (event) => ({
          ...event,
          properties: scrubValue(event.properties ?? {}) as Record<string, unknown>,
        }),
      })
    : null;
  return client;
}

export async function captureServerError(
  error: unknown,
  area: ErrorArea,
  context: ErrorContext = {}
): Promise<void> {
  const posthog = getClient();
  if (!posthog) return;
  try {
    await posthog.captureExceptionImmediate(scrubError(error), {
      properties: {
        ...context,
        area,
        runtime: process.env.NEXT_RUNTIME ?? "nodejs",
        environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development",
      },
    });
  } catch (captureError) {
    console.warn(
      "[observability] could not send error to PostHog:",
      captureError instanceof Error ? captureError.message : captureError
    );
  }
}

const ANALYTICS_ID_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;

export function validAnalyticsId(value: unknown): string | null {
  return typeof value === "string" && ANALYTICS_ID_PATTERN.test(value) ? value : null;
}

export async function captureServerEvent(
  distinctId: string,
  event: string,
  properties: ErrorContext = {}
): Promise<void> {
  const posthog = getClient();
  if (!posthog) return;
  try {
    await posthog.captureImmediate({
      distinctId,
      event,
      properties: { ...properties, $process_person_profile: false },
    });
  } catch (captureError) {
    console.warn(
      "[observability] could not send event to PostHog:",
      captureError instanceof Error ? captureError.message : captureError
    );
  }
}

export function withErrorCapture<Args extends unknown[]>(
  area: ErrorArea,
  handler: (...args: Args) => Promise<Response>
): (...args: Args) => Promise<Response> {
  return async (...args: Args) => {
    try {
      return await handler(...args);
    } catch (error) {
      const request = args[0] instanceof Request ? args[0] : null;
      await captureServerError(error, area, {
        method: request?.method,
        path: request ? new URL(request.url).pathname : undefined,
      });
      throw error;
    }
  };
}
