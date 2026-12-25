import type { Metadata } from "next";
import Link from "next/link";
import { ClaimForm } from "@/components/shop/referrals/ClaimForm";
import { Button } from "@/components/ui/Button";
import { findReferralLink } from "@/lib/referrals/links";
import { referralsOpen } from "@/lib/referrals/settings";
import { REFERRAL_PERCENT_OFF } from "@/lib/referrals/terms";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${REFERRAL_PERCENT_OFF}% off your first order | Motor Element`,
  description: `A friend is giving you ${REFERRAL_PERCENT_OFF}% off your first custom car tee, hoodie or mug.`,
  robots: { index: false, follow: true },
};

export default async function ReferralPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const link = (await referralsOpen()) ? await findReferralLink(code) : null;

  return (
    <div className="mx-auto max-w-2xl px-6 py-16 md:py-24">
      {link ? (
        <>
          <h1 className="font-heading text-[44px] leading-none text-white md:text-display">
            {REFERRAL_PERCENT_OFF}% off your first order
          </h1>
          <p className="mt-6 text-white/80">
            A friend shared Motor Element with you. Turn a photo of your car into art on a tee, hoodie or mug. Enter your
            email and we&apos;ll send your code.
          </p>
          <ClaimForm code={link.code} />
        </>
      ) : (
        <>
          <h1 className="font-heading text-[44px] leading-none text-white md:text-display">This link isn&apos;t active</h1>
          <p className="mt-6 text-white/80">
            Check that the whole link was copied, or ask your friend to send it again. You can still look around.
          </p>
          <Link href="/products" className="mt-8 inline-block">
            <Button size="lg">See all products</Button>
          </Link>
        </>
      )}
    </div>
  );
}
