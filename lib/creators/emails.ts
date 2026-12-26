import { emailFrom, emailReplyTo } from "@/lib/email/layout";
import { getResend, reportEmailFailure } from "@/lib/email/resend";
import { sendAdminAlert } from "@/lib/email/sendAdminAlert";
import {
  renderCreatorAppliedEmail,
  renderCreatorApprovedEmail,
  renderCreatorRejectedEmail,
} from "@/lib/email/templates/creatorEmails";
import { isUndeliverable } from "@/lib/marketing/suppression";
import { requireServiceClient } from "@/lib/supabase/storage";
import { countryName } from "./countries";
import { creatorDashboardUrl, creatorUrl, type CreatorRow } from "./creators";

function render(creator: CreatorRow) {
  switch (creator.status) {
    case "applied":
      return renderCreatorAppliedEmail(creator);
    case "approved":
      return renderCreatorApprovedEmail({ ...creator, url: creatorUrl(creator.code), dashboardUrl: creatorDashboardUrl() });
    case "rejected":
      return renderCreatorRejectedEmail(creator);
    default:
      return null;
  }
}

export const NO_ADDRESS = "There is no address to send to";
export const UNDELIVERABLE = "This address can't receive email";

export async function deliverCreatorEmail(
  to: string,
  email: { subject: string; html: string; text: string },
  idempotencyKey?: string
): Promise<string | null> {
  try {
    if (await isUndeliverable(to)) return UNDELIVERABLE;
    const { error } = await getResend().emails.send(
      { from: emailFrom(), to, replyTo: emailReplyTo(), ...email },
      idempotencyKey ? { idempotencyKey } : undefined
    );
    if (!error) return null;
    await reportEmailFailure("creator", error);
    return error.message;
  } catch (failure) {
    await reportEmailFailure("creator", failure);
    return failure instanceof Error ? failure.message : String(failure);
  }
}

export async function sendCreatorStatusEmail(creator: CreatorRow): Promise<boolean> {
  const email = render(creator);
  const key = `creator/${creator.id}/${creator.status}/${creator.email_sent_at ?? "first"}`;
  const problem = !email
    ? "There is no email for this status"
    : creator.email
      ? await deliverCreatorEmail(creator.email, email, key)
      : NO_ADDRESS;
  const { error } = await requireServiceClient()
    .from("creators")
    .update(problem ? { email_error: problem } : { email_sent_at: new Date().toISOString(), email_error: null })
    .eq("id", creator.id);
  if (error) console.error("[creators] could not record the email", error.message);
  return problem === null;
}

export function alertCreatorApplication(creator: CreatorRow) {
  return sendAdminAlert({
    subject: `${creator.test_mode ? "Test: " : ""}Creator application from ${creator.name}`,
    link: { label: "Review application", path: "/admin/creators?status=applied" },
    lines: [
      ["Instagram", creator.instagram && `https://www.instagram.com/${creator.instagram}`],
      ["TikTok", creator.tiktok && `https://www.tiktok.com/@${creator.tiktok}`],
      ["Country", countryName(creator.country)],
      ["Code they want", creator.code],
      ["Email", creator.email],
    ],
  });
}
