import { isStripeTestMode } from "@/lib/stripe/client";
import { CreatorCodeTakenError, ensureCreatorCode, setCreatorCodeActive } from "@/lib/stripe/creatorCode";
import { requireServiceClient } from "@/lib/supabase/storage";
import { getCreator, type CreatorRow } from "./creators";
import { sendCreatorStatusEmail } from "./emails";

export const CREATOR_DECISIONS = ["approve", "reject", "pause", "resume", "resend"] as const;
type Decision = (typeof CREATOR_DECISIONS)[number];
type Outcome = { ok: boolean; message: string };

const CHANGED: Outcome = { ok: false, message: "This creator's status has changed. Refresh and try again." };
const EMAIL_FAILED = "The email couldn't be sent. Use Resend email to try again.";

async function move(
  creator: CreatorRow,
  status: CreatorRow["status"],
  actor: string,
  values: { promotion_code_id?: string; email_sent_at?: null; email_error?: null } = {}
): Promise<CreatorRow | null> {
  const now = new Date().toISOString();
  const { data, error } = await requireServiceClient()
    .from("creators")
    .update({ ...values, status, decided_by: actor, decided_at: now, updated_at: now })
    .eq("id", creator.id)
    .eq("status", creator.status)
    .select("*");
  if (error) throw new Error(`Creator decision: ${error.message}`);
  return data[0] ?? null;
}

async function approve(creator: CreatorRow, actor: string): Promise<Outcome> {
  let promotionCodeId: string;
  try {
    promotionCodeId = await ensureCreatorCode(creator.id, creator.code);
  } catch (error) {
    if (!(error instanceof CreatorCodeTakenError)) throw error;
    return { ok: false, message: `Another discount already uses ${creator.code}. Turn that one off in Discounts first.` };
  }
  const approved = await move(creator, "approved", actor, {
    promotion_code_id: promotionCodeId,
    email_sent_at: null,
    email_error: null,
  });
  if (!approved) {
    const current = await getCreator(creator.id);
    if (current?.status !== "approved") await setCreatorCodeActive(promotionCodeId, false);
    return CHANGED;
  }
  const sent = await sendCreatorStatusEmail(approved);
  return { ok: true, message: sent ? `${creator.code} is live and emailed.` : `${creator.code} is live. ${EMAIL_FAILED}` };
}

async function reject(creator: CreatorRow, actor: string): Promise<Outcome> {
  const rejected = await move(creator, "rejected", actor, { email_sent_at: null, email_error: null });
  if (!rejected) return CHANGED;
  const sent = await sendCreatorStatusEmail(rejected);
  return { ok: true, message: sent ? "Application rejected and emailed." : `Application rejected. ${EMAIL_FAILED}` };
}

async function setPaused(creator: CreatorRow, paused: boolean, actor: string): Promise<Outcome> {
  if (!creator.promotion_code_id) return CHANGED;
  await setCreatorCodeActive(creator.promotion_code_id, !paused);
  if (!(await move(creator, paused ? "paused" : "approved", actor))) return CHANGED;
  return { ok: true, message: paused ? `${creator.code} no longer works.` : `${creator.code} works again.` };
}

export async function decideCreator(id: string, decision: Decision, actor: string): Promise<Outcome> {
  const creator = await getCreator(id);
  if (!creator) return CHANGED;
  if (creator.test_mode !== isStripeTestMode()) {
    return { ok: false, message: "This application was made in a different Stripe mode, so it can't be changed here." };
  }
  if (decision === "resend") {
    return (await sendCreatorStatusEmail(creator))
      ? { ok: true, message: "Email sent." }
      : { ok: false, message: "The email couldn't be sent." };
  }
  if (decision === "approve" && creator.status === "applied") return approve(creator, actor);
  if (decision === "reject" && creator.status === "applied") return reject(creator, actor);
  if (decision === "pause" && creator.status === "approved") return setPaused(creator, true, actor);
  if (decision === "resume" && creator.status === "paused") return setPaused(creator, false, actor);
  return CHANGED;
}
