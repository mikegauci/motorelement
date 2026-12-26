import { readConsent } from "@/lib/analytics/consent";
import { hasDesignedThisVisit, isDesigning } from "./designActivity";

const PAUSE_AFTER_DESIGN_MS = 5000;

const EXCLUDED_PREFIXES = ["/admin", "/account", "/cart", "/checkout", "/order-confirmation", "/login", "/r", "/s", "/creators"];

function isExcluded(pathname: string) {
  return EXCLUDED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function createOfferTiming({
  isAnswered,
  checkEligible,
  onOpen,
  onIneligible,
}: {
  isAnswered: () => boolean;
  checkEligible: () => Promise<boolean>;
  onOpen: () => void;
  onIneligible: () => void;
}) {
  let pathname = "/";
  let pageSince = Date.now();
  let waiting = false;
  let requested = false;
  let pauseTimer: ReturnType<typeof setTimeout> | undefined;

  function pauseLeft() {
    return hasDesignedThisVisit() ? Math.max(0, pageSince + PAUSE_AFTER_DESIGN_MS - Date.now()) : 0;
  }

  function mustWait() {
    return (
      document.body.dataset.meOverlay === "product-help" ||
      isExcluded(pathname) ||
      !readConsent() ||
      isDesigning() ||
      pauseLeft() > 0
    );
  }

  function hold() {
    waiting = true;
    clearTimeout(pauseTimer);
    if (pauseLeft() > 0) pauseTimer = setTimeout(retry, pauseLeft());
  }

  async function request() {
    if (requested || isAnswered()) return;
    if (mustWait()) return hold();
    requested = true;
    waiting = false;
    const eligible = await checkEligible().catch(() => null);
    if (eligible === null) return;
    if (!eligible || isAnswered()) return onIneligible();
    if (mustWait()) {
      requested = false;
      return hold();
    }
    onOpen();
  }

  function retry() {
    if (waiting) void request();
  }

  return {
    request,
    retry,
    visit(nextPathname: string) {
      if (nextPathname !== pathname) pageSince = Date.now();
      pathname = nextPathname;
      retry();
    },
    stop() {
      clearTimeout(pauseTimer);
    },
  };
}
