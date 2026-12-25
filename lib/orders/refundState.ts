import { giftCardRefundState } from "@/lib/giftCards/orderPayments";
import { getPaymentRefundState } from "@/lib/stripe/refunds";
import type { Order } from "@/types/order";

export interface OrderRefundState {
  amount: number;
  amountRefunded: number;
  cardAmount: number;
  cardRefunded: number;
  giftCardAmount: number;
  giftCardRefunded: number;
}

export async function getOrderRefundState(
  order: Pick<Order, "id" | "stripePaymentId" | "giftCardAmount">
): Promise<OrderRefundState> {
  const none = { amount: 0, amountRefunded: 0 };
  const [card, giftCard] = await Promise.all([
    order.stripePaymentId ? getPaymentRefundState(order.stripePaymentId) : none,
    order.giftCardAmount > 0 ? giftCardRefundState(order.id) : none,
  ]);
  return {
    amount: card.amount + giftCard.amount,
    amountRefunded: card.amountRefunded + giftCard.amountRefunded,
    cardAmount: card.amount,
    cardRefunded: card.amountRefunded,
    giftCardAmount: giftCard.amount,
    giftCardRefunded: giftCard.amountRefunded,
  };
}

export function splitRefund(state: OrderRefundState, amount: number) {
  const card = Math.min(amount, state.cardAmount - state.cardRefunded);
  return { card, giftCard: amount - card };
}
