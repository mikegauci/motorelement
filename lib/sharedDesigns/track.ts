import { isInternalBrowser } from "@/lib/observability/client";
import { findOwnLink } from "./ownLinks";
import type { SharedDesignEvent } from "./path";

export function trackSharedDesign(token: string, event: SharedDesignEvent) {
  if (event !== "share" && (isInternalBrowser() || findOwnLink({ token }))) return;
  void fetch(`/api/shared-designs/${token}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event }),
    keepalive: true,
  }).catch(() => undefined);
}
