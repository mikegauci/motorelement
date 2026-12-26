import { allRows } from "@/lib/supabase/pages";
import { isStripeTestMode } from "@/lib/stripe/client";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { CreatorRow } from "./creators";

export interface CreatorBalance {
  creator_id: string;
  pending: number;
  ready: number;
  sending: number;
  paid: number;
}

const NO_BALANCE = { pending: 0, ready: 0, sending: 0, paid: 0 };

export async function creatorBalances(): Promise<CreatorBalance[]> {
  return allRows<CreatorBalance>("Creator balances", (from, to) => requireServiceClient()
    .rpc("creator_balances", { p_test_mode: isStripeTestMode() })
    .order("creator_id").range(from, to));
}

export async function creatorBalance(creator: Pick<CreatorRow, "id" | "test_mode">): Promise<CreatorBalance> {
  const { data, error } = await requireServiceClient().rpc("creator_balances", {
    p_test_mode: creator.test_mode,
    p_creator_id: creator.id,
  });
  if (error) throw new Error(`Creator balance: ${error.message}`);
  return (data as CreatorBalance[])[0] ?? { creator_id: creator.id, ...NO_BALANCE };
}
