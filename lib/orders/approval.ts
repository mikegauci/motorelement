import type { Order } from "@/types/order";

export const PRINTIFY_ORDERS_URL = "https://printify.com/app/orders";

export function awaitsPrintifyApproval(
  order: Pick<Order, "status" | "printifyOrderId" | "printifyStatus">
): boolean {
  return (
    order.status === "paid" &&
    !!order.printifyOrderId &&
    (!order.printifyStatus || order.printifyStatus === "on-hold")
  );
}
