import { isSharedDesignToken } from "@/lib/sharedDesigns/path";
import { createVisitSource } from "./visitSource";

export const {
  remember: rememberShared,
  source: sharedSource,
  applyConsent: applySharedSourceConsent,
} = createVisitSource("me_shared", isSharedDesignToken);
