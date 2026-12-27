import { unstable_cache } from "next/cache";
import { featureAccess, featureSwitch } from "@/lib/shop/featureSwitch";

export const CORNER_TAG = "customers-corner-enabled";

export const { get: getCornerSwitch, set: setCornerEnabled } = featureSwitch("customers_corner_settings");

const cachedEnabled = unstable_cache(async () => (await getCornerSwitch()).enabled, [CORNER_TAG], {
  tags: [CORNER_TAG],
  revalidate: 3600,
});

export type CornerAccess = "open" | "staff" | "closed";

export async function cornerPromoted(): Promise<boolean> {
  if (process.env.VERCEL_ENV === "preview") return false;
  return cachedEnabled().catch(() => false);
}

export async function cornerAccess(): Promise<CornerAccess> {
  return featureAccess(getCornerSwitch);
}
