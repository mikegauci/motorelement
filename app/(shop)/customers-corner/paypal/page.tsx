import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmPaypal } from "@/components/shop/creators/ConfirmPaypal";
import { Button } from "@/components/ui/Button";
import { findOwnerPaypalChange } from "@/lib/customersCorner/ownerPaypal";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Confirm your PayPal email | Motor Element",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function OwnerPaypalPage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string | string[] }>;
}) {
  const token = (await searchParams).t;
  const paypalEmail = await findOwnerPaypalChange(token);

  if (!paypalEmail || typeof token !== "string") {
    return (
      <div className="mx-auto max-w-2xl px-6 py-16 md:py-24">
        <h1 className="font-heading text-[44px] leading-none text-white md:text-display">This link doesn&apos;t work</h1>
        <p className="mt-6 text-white/80">
          It was already used, replaced by a newer one, or it has expired. Contact us if you still want to change your
          PayPal email.
        </p>
        <Link href="/contact" className="mt-8 inline-block">
          <Button size="lg">Contact us</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-6 py-16 md:py-24">
      <h1 className="font-heading text-[44px] leading-none text-white md:text-display">Confirm your PayPal email</h1>
      <ConfirmPaypal endpoint="/api/customers-corner/paypal" token={token} paypalEmail={paypalEmail} />
    </div>
  );
}
