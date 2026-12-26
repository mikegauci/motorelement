import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import { getCreator } from "./creators";

type Outcome = { ok: boolean; message: string };

const PROBLEMS: Record<string, string> = {
  still_active: "Pause this creator first, so their code stops working.",
  payout_open: "Finish or cancel their open payout first.",
};

export async function eraseCreator(id: string, confirmEmail: string, actor: string): Promise<Outcome> {
  const creator = await getCreator(id);
  if (!creator || creator.status === "erased") return { ok: false, message: "This creator is already erased." };
  if (creator.test_mode !== isStripeTestMode()) {
    return { ok: false, message: "This creator is from a different Stripe mode, so they can't be erased here." };
  }
  if (confirmEmail !== creator.email) return { ok: false, message: "That doesn't match their email." };
  const { error } = await requireServiceClient().rpc("erase_creator", { p_creator_id: id, p_actor: actor });
  if (!error) return { ok: true, message: "Their personal data was erased." };
  if (PROBLEMS[error.message]) return { ok: false, message: PROBLEMS[error.message] };
  throw new Error(`Erase creator: ${error.message}`);
}
