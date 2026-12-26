import { featureSwitch, featureAccess } from "@/lib/shop/featureSwitch";
import { unstable_cache } from "next/cache";

export const CREATORS_TAG = "creators-enabled";

export const { get: getCreatorSwitch, set: setCreatorsEnabled } = featureSwitch("creator_settings");

const cachedEnabled = unstable_cache(async () => (await getCreatorSwitch()).enabled, [CREATORS_TAG], {
  tags: [CREATORS_TAG],
  revalidate: 3600,
});

export async function creatorsPromoted(): Promise<boolean> {
  return cachedEnabled().catch(() => false);
}

export async function creatorAccess(): Promise<"open" | "staff" | "closed"> {
  return featureAccess(getCreatorSwitch);
}
