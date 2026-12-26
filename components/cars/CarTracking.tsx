"use client";

import { useEffect, type ComponentProps } from "react";
import Link from "next/link";
import { readConsent } from "@/lib/analytics/consent";
import { rememberCar } from "@/lib/analytics/carSource";
import { trackEvent } from "@/lib/analytics/ga";
import { startPostHog } from "@/lib/observability/client";

function trackCar(name: string, params: { car: string; product?: string }) {
  const consent = readConsent();
  if (consent === "rejected") return;
  startPostHog(consent);
  trackEvent(name, params);
}

export function CarPageVisit({ car }: { car: string }) {
  useEffect(() => {
    rememberCar(car);
    trackCar("view_car", { car });
  }, [car]);
  return null;
}

export function CarProductLink({
  car,
  product,
  ...link
}: ComponentProps<typeof Link> & { car: string | null; product: string }) {
  return <Link {...link} onClick={() => car && trackCar("select_car_product", { car, product })} />;
}
