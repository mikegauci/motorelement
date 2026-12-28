"use client";

import { useEffect, useState } from "react";

interface ListingOffer {
  teePrice: number | null;
}

let request: Promise<ListingOffer | null> | null = null;

function fetchOffer() {
  request ??= fetch("/api/customers-corner/listing", { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : null))
    .then((data: { available?: boolean; teePrice?: number | null } | null) =>
      data?.available === true ? { teePrice: data.teePrice ?? null } : null
    )
    .catch(() => {
      request = null;
      return null;
    });
  return request;
}

export function useListingOffer(enabled: boolean) {
  const [offer, setOffer] = useState<ListingOffer | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetchOffer().then((next) => {
      if (active) setOffer(next);
    });
    return () => {
      active = false;
    };
  }, [enabled]);
  return enabled ? offer : null;
}
