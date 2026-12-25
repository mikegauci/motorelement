import { randomUUID } from "node:crypto";
import { sendAdminAlert } from "@/lib/email/sendAdminAlert";
import { captureServerError } from "@/lib/observability/server";
import { getStripe, type Stripe } from "@/lib/stripe/client";
import { upsertCustomerByEmail } from "@/lib/supabase/queries/customers";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Tables } from "@/types/supabase";
import { issueGiftCard } from "./balance";
import { sendDueGiftCardEmails } from "./deliveries";
import { formatDay, formatGiftValue, GIFT_CARDS_PATH, purchaseReference, SEND_TIME } from "./options";
import type { GiftCardPurchaseInput } from "./purchaseInput";

type GiftCardPurchaseRow = Tables<"gift_card_purchases">;

const CHECKOUT_EXPIRY_SECONDS = 31 * 60;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function giftCardPurchaseId(source: { metadata?: Stripe.Metadata | null }): string | null {
  const id = source.metadata?.giftCardPurchaseId;
  return id && UUID_PATTERN.test(id) ? id : null;
}

async function findPurchase(column: "id" | "stripe_session_id", value: string): Promise<GiftCardPurchaseRow | null> {
  const { data, error } = await requireServiceClient()
    .from("gift_card_purchases")
    .select("*")
    .eq(column, value)
    .maybeSingle();
  if (error) throw new Error(`Gift card purchase lookup: ${error.message}`);
  return data;
}

export function getGiftCardPurchase(id: string) {
  return findPurchase("id", id);
}

export function getGiftCardPurchaseBySession(sessionId: string) {
  return findPurchase("stripe_session_id", sessionId);
}

export async function deleteUnpaidPurchase(id: string) {
  const { error } = await requireServiceClient()
    .from("gift_card_purchases")
    .delete()
    .eq("id", id)
    .eq("status", "pending");
  if (error) throw new Error(`Gift card purchase cleanup: ${error.message}`);
}

export async function startGiftCardCheckout(input: GiftCardPurchaseInput, origin: string): Promise<string> {
  const id = randomUUID();
  const db = requireServiceClient();
  const { data: purchase, error } = await db
    .from("gift_card_purchases")
    .insert({
      id,
      amount: input.amount,
      recipient_name: input.recipientName,
      recipient_email: input.recipientEmail,
      sender_name: input.senderName,
      message: input.message,
      deliver_on: input.deliverOn,
      test_mode: !/^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY?.trim() ?? ""),
    })
    .select("purchase_number")
    .single();
  if (error) throw new Error(`Gift card purchase insert: ${error.message}`);

  try {
    const session = await getStripe().checkout.sessions.create(
      {
        mode: "payment",
        line_items: [
          {
            price_data: {
              currency: "usd",
              product_data: {
                name: "Motor Element digital gift card",
                description: "Delivered by email. Never expires.",
              },
              unit_amount: input.amount,
            },
            quantity: 1,
          },
        ],
        adaptive_pricing: { enabled: false },
        client_reference_id: id,
        success_url: `${origin}${GIFT_CARDS_PATH}/confirmation?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}${GIFT_CARDS_PATH}`,
        expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_EXPIRY_SECONDS,
        metadata: { giftCardPurchaseId: id },
        payment_intent_data: {
          description: `Gift card ${purchaseReference(purchase.purchase_number)}`,
          metadata: { giftCardPurchaseId: id },
        },
      },
      { idempotencyKey: `gift-card-checkout-${id}` }
    );
    if (!session.url) throw new Error("Stripe returned no checkout URL");
    const stored = await db.from("gift_card_purchases").update({ stripe_session_id: session.id }).eq("id", id);
    if (stored.error) throw new Error(`Gift card session store: ${stored.error.message}`);
    return session.url;
  } catch (failure) {
    await deleteUnpaidPurchase(id).catch((cleanup) => console.error("[gift-cards] cleanup failed", id, cleanup));
    throw failure;
  }
}

export async function completeGiftCardPurchase(session: Stripe.Checkout.Session, purchaseId: string): Promise<void> {
  if (session.payment_status === "unpaid") return;

  const purchase = await getGiftCardPurchase(purchaseId);
  if (!purchase) {
    await captureServerError(new Error("Paid session for unknown gift card purchase"), "gift_cards", {
      sessionId: session.id,
      purchaseId,
    });
    await sendAdminAlert({
      subject: "Paid Stripe session with unknown gift card purchase",
      lines: [
        ["Stripe session", session.id],
        ["Purchase id in metadata", purchaseId],
        ["Amount", formatGiftValue(session.amount_total ?? 0)],
        ["Next step", "Refund the payment in Stripe, or issue the card by hand."],
      ],
    });
    return;
  }
  if (
    session.id !== purchase.stripe_session_id ||
    session.payment_status !== "paid" ||
    session.amount_total !== purchase.amount ||
    session.currency !== "usd" ||
    session.livemode === purchase.test_mode
  ) {
    throw new Error("Gift card checkout mismatch");
  }

  if (purchase.status === "pending") await issuePurchasedCard(session, purchase);
  await sendDueGiftCardEmails({ purchaseId: purchase.id });
}

async function issuePurchasedCard(session: Stripe.Checkout.Session, purchase: GiftCardPurchaseRow) {
  const email = session.customer_details?.email?.trim().toLowerCase() || null;
  let customerId: string | null = null;
  if (email) {
    const customer = await upsertCustomerByEmail({ email, name: session.customer_details?.name ?? null });
    if (customer.error) throw new Error(`Customer upsert failed: ${customer.error}`);
    customerId = customer.data?.id ?? null;
  }

  const refundedFirst = purchase.amount_refunded >= purchase.amount;
  const issued = refundedFirst
    ? null
    : await issueGiftCard({
        key: `purchase:${purchase.id}`,
        kind: "gift_card",
        source: "purchase",
        amount: purchase.amount,
        customerId,
      });
  const { data: completed, error } = await requireServiceClient().rpc("complete_gift_card_purchase", {
    p_purchase_id: purchase.id,
    p_gift_card_id: issued?.card.id ?? null,
    p_payment_id:
      typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? null,
    p_buyer_email: email,
    p_customer_id: customerId,
  });
  if (error) throw new Error(`complete_gift_card_purchase failed: ${error.message}`);
  if (!completed || !issued) return;
  await sendAdminAlert({
    subject: `Gift card sold: ${formatGiftValue(purchase.amount)} (${purchaseReference(purchase.purchase_number)})`,
    giftCardId: issued.card.id,
    lines: [
      ["Buyer", email],
      ["Sends", purchase.deliver_on ? `${formatDay(purchase.deliver_on)}, ${SEND_TIME}` : "Now"],
    ],
  });
}

export async function refundGiftCardPurchase(charge: Stripe.Charge, purchaseId: string): Promise<void> {
  const { data, error } = await requireServiceClient().rpc("refund_gift_card_purchase", {
    p_purchase_id: purchaseId,
    p_amount_refunded: charge.amount_refunded,
  });
  if (error?.message === "purchase_not_found") {
    console.warn("[gift-cards] refund for unknown purchase", purchaseId);
    return;
  }
  if (error) throw new Error(`refund_gift_card_purchase failed: ${error.message}`);
  const purchase = data as GiftCardPurchaseRow;
  const missing = purchase.amount_refunded - purchase.refund_removed;
  if (!purchase.gift_card_id || missing <= 0) return;
  await sendAdminAlert({
    subject: `Refunded gift card ${purchaseReference(purchase.purchase_number)} was already used`,
    giftCardId: purchase.gift_card_id,
    lines: [
      ["Refunded", formatGiftValue(purchase.amount_refunded)],
      ["Taken off the card", formatGiftValue(purchase.refund_removed)],
      ["Already spent or held", formatGiftValue(missing)],
      ["Buyer", purchase.buyer_email],
      ["Next step", "Check the card's history, then decide whether to follow up on the orders it paid for."],
    ],
  });
}
