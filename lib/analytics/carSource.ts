import { isCarSlug } from "@/lib/cars/path";
import { createVisitSource } from "./visitSource";

export const {
  remember: rememberCar,
  source: carSource,
  applyConsent: applyCarSourceConsent,
} = createVisitSource("me_car", isCarSlug);
