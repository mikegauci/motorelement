import Link from "next/link";
import { creatorBalance } from "@/lib/creators/balances";
import { signedInCreator } from "@/lib/creators/session";
import { CREATOR_DASHBOARD_PATH } from "@/lib/creators/terms";
import { formatPrice } from "@/lib/email/layout";
import { captureServerError } from "@/lib/observability/server";

async function creatorSummary() {
  const creator = await signedInCreator();
  return creator && { code: creator.code, balance: await creatorBalance(creator) };
}

export async function AccountCreator() {
  const summary = await creatorSummary().catch(async (error) => {
    await captureServerError(error, "creators", { step: "account" });
    return null;
  });
  if (!summary) return null;
  const { code, balance } = summary;

  return (
    <div className="mt-8 border border-border bg-obsidian p-6">
      <h2 className="font-heading text-2xl text-white">CREATOR DASHBOARD</h2>
      <p className="mt-3 font-body text-sm text-muted">
        Code <span className="font-mono text-white">{code}</span>. {formatPrice(balance.pending)} pending,{" "}
        {formatPrice(Math.max(0, balance.ready))} ready.
      </p>
      <Link
        href={CREATOR_DASHBOARD_PATH}
        className="mt-4 inline-block font-body text-sm text-white underline underline-offset-2 hover:text-ignition"
      >
        See clicks, orders and payouts
      </Link>
    </div>
  );
}
