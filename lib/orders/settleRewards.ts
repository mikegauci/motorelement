import { settleCreatorCommissionSafely } from "@/lib/creators/commission";
import { settleCornerCommissionSafely } from "@/lib/customersCorner/commission";
import { settleReferralSafely } from "@/lib/referrals/settle";

export async function settleOrderRewards(orderId: string): Promise<void> {
  await settleReferralSafely(orderId);
  await settleCornerCommissionSafely(orderId);
  await settleCreatorCommissionSafely(orderId);
}
