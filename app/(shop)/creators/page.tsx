import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApplyForm } from "@/components/shop/creators/ApplyForm";
import { Container } from "@/components/ui/Container";
import { payableCountries } from "@/lib/creators/countries";
import { creatorAccess } from "@/lib/creators/settings";
import {
  CREATOR_COMMISSION_PERCENT,
  CREATOR_DASHBOARD_PATH,
  CREATOR_MINIMUM_PAYOUT,
  CREATOR_PAYABLE_DAYS,
  CREATOR_PERCENT_OFF,
  CREATOR_TERMS,
  CREATORS_PATH,
} from "@/lib/creators/terms";
import { pageMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-dynamic";

const STEPS = [
  { title: "Apply", body: "Tell us where you post and choose your code. We look at every account ourselves." },
  {
    title: "Share",
    body: `Your followers get ${CREATOR_PERCENT_OFF}% off with your code, or with the link in your bio.`,
  },
  {
    title: "Get paid",
    body: `You earn ${CREATOR_COMMISSION_PERCENT}% of what they pay for products. We pay by PayPal once an order was delivered ${CREATOR_PAYABLE_DAYS} days ago and you're owed ${CREATOR_MINIMUM_PAYOUT}.`,
  },
];

export async function generateMetadata(): Promise<Metadata> {
  const metadata = pageMetadata({
    title: "Creators | Motor Element",
    description: `Post about cars on Instagram or TikTok? Give your followers ${CREATOR_PERCENT_OFF}% off and earn ${CREATOR_COMMISSION_PERCENT}% on every order.`,
    path: CREATORS_PATH,
  });
  return (await creatorAccess()) === "open" ? metadata : { ...metadata, robots: { index: false, follow: false } };
}

export default async function CreatorsPage() {
  const access = await creatorAccess();
  if (access === "closed") notFound();

  return (
    <div className="bg-void py-12 md:py-20">
      <Container>
        {access === "staff" && (
          <p role="status" className="mb-8 border border-yellow-500/40 bg-yellow-900/20 px-4 py-3 text-sm text-yellow-200">
            Applications are closed to the public. Only signed-in staff can see this page and apply.
          </p>
        )}
        <h1 className="max-w-4xl font-heading text-[44px] leading-none text-white md:text-display">
          Give {CREATOR_PERCENT_OFF}% off. Earn {CREATOR_COMMISSION_PERCENT}%.
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/80">
          If you post about cars on Instagram or TikTok, get your own code for custom car tees, hoodies, mugs and prints.
        </p>
        <p className="mt-4 text-sm text-muted">
          Already a creator?{" "}
          <Link href={CREATOR_DASHBOARD_PATH} className="text-white underline underline-offset-2 hover:text-ignition">
            Open your dashboard
          </Link>
        </p>

        <ol className="mt-12 grid gap-8 border-t border-border pt-8 md:grid-cols-3">
          {STEPS.map((step) => (
            <li key={step.title}>
              <h2 className="font-heading text-3xl text-white">{step.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-white/80">{step.body}</p>
            </li>
          ))}
        </ol>

        <section aria-labelledby="apply" className="mt-16 max-w-3xl">
          <h2 id="apply" className="mb-8 font-heading text-4xl text-white">
            Apply
          </h2>
          <ApplyForm countries={payableCountries()} />
        </section>

        <section aria-labelledby="terms" className="mt-20 max-w-3xl border-t border-border pt-10">
          <h2 id="terms" className="scroll-mt-28 font-heading text-4xl text-white">
            Creator terms
          </h2>
          <dl className="mt-8 space-y-6">
            {CREATOR_TERMS.map((term) => (
              <div key={term.title}>
                <dt className="font-sub text-sm font-bold uppercase tracking-widest text-white">{term.title}</dt>
                <dd className="mt-2 text-sm leading-relaxed text-white/80">{term.body}</dd>
              </div>
            ))}
          </dl>
        </section>
      </Container>
    </div>
  );
}
