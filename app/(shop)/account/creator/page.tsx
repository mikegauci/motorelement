import type { Metadata } from "next";
import Link from "next/link";
import { CreatorDashboardView } from "@/components/shop/creators/CreatorDashboardView";
import { SignOutButton } from "@/components/shop/orders/SignOutButton";
import { creatorDashboard, pageNumber } from "@/lib/creators/dashboard";
import { signedInCreator } from "@/lib/creators/session";
import { CREATORS_PATH } from "@/lib/creators/terms";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Creator dashboard | Motor Element",
  robots: { index: false, follow: false },
};

const linkClass = "text-white underline underline-offset-2 hover:text-ignition";

export default async function CreatorDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const creator = await signedInCreator();

  return (
    <div className="mx-auto max-w-3xl px-6 py-24">
      <Link href="/account" className="font-body text-sm text-muted underline underline-offset-2 hover:text-white">
        My account
      </Link>
      <div className="mt-4 flex items-start justify-between gap-4">
        <h1 className="font-heading text-[44px] leading-none text-white md:text-display">CREATOR DASHBOARD</h1>
        <SignOutButton />
      </div>
      {creator ? (
        <CreatorDashboardView dashboard={await creatorDashboard(creator, pageNumber((await searchParams).page))} />
      ) : (
        <div className="mt-8 border border-border bg-obsidian p-6 text-sm leading-relaxed text-white/80">
          <p>There&apos;s no creator dashboard for this sign-in.</p>
          <p className="mt-3">
            Already a creator? Sign out, then ask for a new sign-in link with the email you applied with. Not a creator
            yet?{" "}
            <Link href={CREATORS_PATH} className={linkClass}>
              See how it works
            </Link>
            .
          </p>
        </div>
      )}
    </div>
  );
}
