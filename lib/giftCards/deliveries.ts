import { emailFrom, emailReplyTo } from "@/lib/email/layout";
import { getResend, reportEmailFailure } from "@/lib/email/resend";
import { sendAdminAlert } from "@/lib/email/sendAdminAlert";
import { renderGiftCardDelivery, renderGiftCardReceipt } from "@/lib/email/templates/giftCardEmails";
import { captureServerError } from "@/lib/observability/server";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Tables } from "@/types/supabase";
import { readGiftCardCode, type GiftCardRow } from "./balance";
import { purchaseReference, purchaseSendTime } from "./options";
import { giftCardPrintUrl } from "./printLink";

type GiftCardEmailRow = Tables<"gift_card_emails">;
type GiftCardEmailKind = "delivery" | "receipt";
type EmailUpdate = Partial<Pick<GiftCardEmailRow, "status" | "error" | "resend_id" | "sent_at" | "send_after">>;
type PurchaseWithCard = Tables<"gift_card_purchases"> & {
  card: Pick<GiftCardRow, "status" | "code_hash" | "code_encrypted"> | null;
};
type Outcome = "sent" | "retrying" | "failed" | "cancelled" | "busy";

const MINUTE_MS = 60 * 1000;
const RETRY_AFTER_MINUTES = [15, 30, 60, 120, 240, 480];
const MAX_ATTEMPTS = RETRY_AFTER_MINUTES.length + 1;
const STALE_SENDING_MS = 15 * MINUTE_MS;
const BATCH_SIZE = 200;
const RUN_LIMIT_MS = 60 * 1000;

async function updateEmail(id: string, update: EmailUpdate) {
  const { error } = await requireServiceClient()
    .from("gift_card_emails")
    .update({ ...update, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(`Gift card email update: ${error.message}`);
}

async function claim(row: GiftCardEmailRow): Promise<boolean> {
  const { data, error } = await requireServiceClient()
    .from("gift_card_emails")
    .update({ status: "sending", attempts: row.attempts + 1, updated_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("status", row.status)
    .eq("updated_at", row.updated_at)
    .select("id");
  if (error) throw new Error(`Gift card email claim: ${error.message}`);
  return data.length > 0;
}

async function loadPurchase(id: string): Promise<PurchaseWithCard> {
  const { data, error } = await requireServiceClient()
    .from("gift_card_purchases")
    .select("*, card:gift_cards(status, code_hash, code_encrypted)")
    .eq("id", id)
    .returns<PurchaseWithCard[]>()
    .single();
  if (error) throw new Error(`Gift card purchase lookup: ${error.message}`);
  return data as PurchaseWithCard;
}

async function giveUp(row: GiftCardEmailRow, purchase: PurchaseWithCard, message: string): Promise<Outcome> {
  await updateEmail(row.id, { status: "failed", error: message });
  await sendAdminAlert({
    subject: `Gift card ${purchaseReference(purchase.purchase_number)} email was not delivered`,
    giftCardId: purchase.gift_card_id,
    lines: [
      ["Email", row.kind === "delivery" ? "Gift card to the recipient" : "Receipt to the buyer"],
      ["To", row.recipient],
      ["Error", message],
      ["Next step", "Check the address, then resend from the gift card page."],
    ],
  });
  return "failed";
}

async function send(row: GiftCardEmailRow, purchase: PurchaseWithCard, card: NonNullable<PurchaseWithCard["card"]>) {
  const details = {
    reference: purchaseReference(purchase.purchase_number),
    amount: purchase.amount - purchase.amount_refunded,
    recipientName: purchase.recipient_name,
    recipientEmail: purchase.recipient_email,
    senderName: purchase.sender_name,
    message: purchase.message,
    sendTime: purchaseSendTime(purchase),
    printUrl: giftCardPrintUrl(purchase.id),
  };
  const email =
    row.kind === "delivery"
      ? renderGiftCardDelivery({ ...details, code: readGiftCardCode(card) })
      : renderGiftCardReceipt(details);
  const { data, error } = await getResend().emails.send(
    { from: emailFrom(), to: row.recipient, replyTo: emailReplyTo(), ...email },
    { idempotencyKey: `gift-card-email/${row.id}` }
  );
  if (error) throw new Error(error.message);
  return data?.id ?? null;
}

async function processEmail(row: GiftCardEmailRow): Promise<Outcome> {
  if (!(await claim(row))) return "busy";
  const purchase = await loadPurchase(row.purchase_id);
  if (purchase.status !== "paid" || purchase.card?.status !== "active") {
    await updateEmail(row.id, { status: "cancelled", error: "The card is not active" });
    return "cancelled";
  }
  if (row.attempts >= MAX_ATTEMPTS) {
    return giveUp(row, purchase, "Sending was interrupted. The email may have arrived.");
  }

  let resendId: string | null;
  try {
    resendId = await send(row, purchase, purchase.card);
  } catch (failure) {
    await reportEmailFailure(`gift_card_${row.kind}`, failure);
    const message = (failure instanceof Error ? failure.message : String(failure)).slice(0, 500);
    const delay = RETRY_AFTER_MINUTES[row.attempts];
    if (delay === undefined) return giveUp(row, purchase, message);
    await updateEmail(row.id, {
      status: "scheduled",
      error: message,
      send_after: new Date(Date.now() + delay * MINUTE_MS).toISOString(),
    });
    return "retrying";
  }
  await updateEmail(row.id, {
    status: "sent",
    error: null,
    resend_id: resendId,
    sent_at: new Date().toISOString(),
  });
  return "sent";
}

export async function sendDueGiftCardEmails({ purchaseId }: { purchaseId?: string } = {}) {
  const counts: Record<Outcome, number> = { sent: 0, retrying: 0, failed: 0, cancelled: 0, busy: 0 };
  const started = Date.now();
  const staleBefore = new Date(started - STALE_SENDING_MS).toISOString();
  let query = requireServiceClient()
    .from("gift_card_emails")
    .select("*")
    .lte("send_after", new Date(started).toISOString())
    .or(`status.eq.scheduled,and(status.eq.sending,updated_at.lt.${staleBefore})`)
    .order("send_after", { ascending: true })
    .limit(BATCH_SIZE);
  if (purchaseId) query = query.eq("purchase_id", purchaseId);
  const { data, error } = await query.returns<GiftCardEmailRow[]>();
  if (error) throw new Error(`Due gift card emails: ${error.message}`);

  for (const row of data) {
    if (Date.now() - started > RUN_LIMIT_MS) break;
    try {
      counts[await processEmail(row)] += 1;
    } catch (failure) {
      console.error("[gift-cards] email run failed", row.id, failure instanceof Error ? failure.message : failure);
      await captureServerError(failure, "gift_cards", { emailId: row.id });
      counts.retrying += 1;
    }
  }
  return counts;
}

export async function queueGiftCardEmail(input: {
  id: string;
  purchaseId: string;
  kind: GiftCardEmailKind;
  recipient: string;
  actor: string;
}): Promise<{ queued: boolean }> {
  const { error } = await requireServiceClient().from("gift_card_emails").insert({
    id: input.id,
    purchase_id: input.purchaseId,
    kind: input.kind,
    recipient: input.recipient,
    actor: input.actor,
  });
  if (error?.code === "23505") return { queued: false };
  if (error) throw new Error(`Gift card email insert: ${error.message}`);
  return { queued: true };
}

export async function correctGiftCardRecipient(
  purchaseId: string,
  email: string,
  actor: string
): Promise<"moved" | "saved" | "in_progress" | "inactive"> {
  const { data, error } = await requireServiceClient().rpc("correct_gift_card_recipient", {
    p_purchase_id: purchaseId,
    p_email: email,
    p_actor: actor,
  });
  if (error?.message === "delivery_in_progress") return "in_progress";
  if (error?.message === "purchase_not_active") return "inactive";
  if (error) throw new Error(`correct_gift_card_recipient failed: ${error.message}`);
  return data ? "moved" : "saved";
}
