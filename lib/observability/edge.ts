import { scrubError } from "./scrub";

const DEFAULT_HOST = "https://us.i.posthog.com";

export async function captureEdgeError(
  error: unknown,
  context: Record<string, string | undefined> = {}
): Promise<void> {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  if (!key) return;
  const scrubbed = scrubError(error);
  const host = (process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || DEFAULT_HOST).replace(/\/$/, "");
  try {
    await fetch(`${host}/i/v0/e/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: key,
        event: "$exception",
        distinct_id: crypto.randomUUID(),
        properties: {
          ...context,
          area: "middleware",
          runtime: "edge",
          environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development",
          $process_person_profile: false,
          $exception_level: "error",
          $exception_list: [
            {
              type: scrubbed.name,
              value: scrubbed.message,
              mechanism: { handled: false, synthetic: false },
            },
          ],
        },
      }),
    });
  } catch (captureError) {
    console.warn(
      "[observability] could not send middleware error to PostHog:",
      captureError instanceof Error ? captureError.message : captureError
    );
  }
}
