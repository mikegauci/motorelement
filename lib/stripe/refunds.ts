import { getStripe } from "./client";

export type PaymentRefundState = {
  amount: number;
  amountRefunded: number;
  currency: string;
};

export async function getPaymentRefundState(
  paymentIntentId: string
): Promise<PaymentRefundState> {
  const intent = await getStripe().paymentIntents.retrieve(paymentIntentId, {
    expand: ["latest_charge"],
  });
  const charge =
    intent.latest_charge && typeof intent.latest_charge === "object"
      ? intent.latest_charge
      : null;
  return {
    amount: charge?.amount ?? intent.amount_received ?? intent.amount,
    amountRefunded: charge?.amount_refunded ?? 0,
    currency: charge?.currency ?? intent.currency,
  };
}

export async function createOrderRefund({
  paymentIntentId,
  amount,
  orderId,
  reason,
  adminEmail,
  idempotencyKey,
}: {
  paymentIntentId: string;
  amount: number;
  orderId: string;
  reason: string;
  adminEmail: string;
  idempotencyKey: string;
}) {
  return getStripe().refunds.create(
    {
      payment_intent: paymentIntentId,
      amount,
      reason: "requested_by_customer",
      metadata: {
        orderId,
        source: "admin",
        admin: adminEmail.slice(0, 200),
        note: reason.slice(0, 450),
      },
    },
    { idempotencyKey }
  );
}

export function stripeDashboardUrl(paymentIntentId: string): string {
  const testMode = !process.env.STRIPE_SECRET_KEY?.startsWith("sk_live");
  return `https://dashboard.stripe.com/${testMode ? "test/" : ""}payments/${paymentIntentId}`;
}
