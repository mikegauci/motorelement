import { giftCardSpendingAccess } from "@/lib/giftCards/sales";
import { captureServerError } from "@/lib/observability/server";
import { referralSummaryFor } from "@/lib/referrals/links";
import { referralsOpen } from "@/lib/referrals/settings";
import { ReferralCredits } from "./ReferralCredits";
import { ReferralShare } from "./ReferralShare";

export async function AccountReferrals({ email }: { email: string }) {
  const summary = await referralSummaryFor(email).catch(async (error) => {
    await captureServerError(error, "referrals", { step: "account" });
    return null;
  });
  if (!summary) return null;
  const [open, spending] = await Promise.all([referralsOpen(), giftCardSpendingAccess()]);
  const { url, waiting, earned, credits } = summary;
  if (!open && credits.length === 0) return null;

  return (
    <div className="mt-8 border border-border bg-obsidian p-6">
      {open && <ReferralShare url={url} />}
      {waiting + earned > 0 && (
        <p className={`text-sm text-white ${open ? "mt-6 border-t border-border pt-6" : ""}`}>
          {earned} {earned === 1 ? "credit" : "credits"} earned
          {waiting > 0 && `, ${waiting} on the way`}
        </p>
      )}
      {credits.length > 0 && <ReferralCredits credits={credits} canSpend={spending !== "closed"} />}
    </div>
  );
}
