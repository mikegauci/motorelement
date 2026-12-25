import { captureServerError } from "@/lib/observability/server";
import { referralUrlFor } from "@/lib/referrals/links";
import { referralsOpen } from "@/lib/referrals/settings";
import { ReferralShare } from "./ReferralShare";

export async function OrderReferral({ email }: { email: string }) {
  if (!(await referralsOpen())) return null;
  const url = await referralUrlFor(email).catch(async (error) => {
    await captureServerError(error, "referrals", { step: "order_confirmation" });
    return null;
  });
  if (!url) return null;
  return (
    <div className="mt-8 border border-border bg-obsidian p-8">
      <ReferralShare url={url} />
    </div>
  );
}
