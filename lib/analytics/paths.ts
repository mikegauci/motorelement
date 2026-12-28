import { GIFT_CARD_PRINT_PATH } from "@/lib/giftCards/options";
import { CREATOR_PAYPAL_PATH } from "@/lib/creators/terms";
import { OWNER_PAYPAL_PATH } from "@/lib/customersCorner/terms";
import { isSharedDesignPath, SHARE_PAGE_PATH } from "@/lib/sharedDesigns/path";
import { REMINDERS_PATH } from "@/lib/shop/giftIdeas";

export function isTrackedPath(pathname: string) {
  return (
    !pathname.startsWith("/auth/") &&
    !pathname.startsWith("/admin") &&
    !pathname.startsWith("/api") &&
    !isSharedDesignPath(pathname) &&
    pathname !== GIFT_CARD_PRINT_PATH &&
    pathname !== REMINDERS_PATH &&
    pathname !== CREATOR_PAYPAL_PATH &&
    pathname !== OWNER_PAYPAL_PATH &&
    pathname !== SHARE_PAGE_PATH
  );
}
