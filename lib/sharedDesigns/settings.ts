import { featureSwitch } from "@/lib/shop/featureSwitch";
import { staffSession } from "@/lib/auth/admin";
import { captureServerError } from "@/lib/observability/server";

export const { get: getSharingSwitch, set: setSharingEnabled } = featureSwitch("shared_design_settings");

export async function sharingLive(): Promise<boolean> {
  if (process.env.VERCEL_ENV === "preview") return false;
  return getSharingSwitch().then(
    (setting) => setting.enabled,
    async (error) => {
      await captureServerError(error, "shared_designs", { step: "settings" });
      return false;
    }
  );
}

export async function canShareDesigns(): Promise<boolean> {
  if (await sharingLive()) return true;
  return !!(await staffSession().catch(() => null));
}
