import { getContent } from "@/lib/content/queries";
import { getRecentOrderToasts } from "@/lib/conversion/recentOrders";
import { FIRST_ORDER_CODE_DAYS, FIRST_ORDER_PERCENT_OFF } from "@/lib/conversion/offer";
import { FirstOrderPopup } from "./FirstOrderPopup";
import { RecentOrderToasts } from "./RecentOrderToasts";

export async function ConversionWidgets() {
  const settings = await getContent("conversion");
  const toasts = settings.recentOrderToasts ? await getRecentOrderToasts() : [];

  return (
    <>
      {settings.firstOrderPopup && (
        <FirstOrderPopup percentOff={FIRST_ORDER_PERCENT_OFF} days={FIRST_ORDER_CODE_DAYS} />
      )}
      {toasts.length > 0 && <RecentOrderToasts toasts={toasts} />}
    </>
  );
}
