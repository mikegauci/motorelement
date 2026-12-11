import type { Metadata } from "next";
import Link from "next/link";
import { TrackOrderForm } from "@/components/shop/orders/TrackOrderForm";

export const metadata: Metadata = {
  title: "Track your order | Motor Element",
  description: "Check the status, tracking and artwork downloads for your Motor Element order.",
  robots: { index: false, follow: true },
};

export default function TrackOrderPage() {
  return (
    <div className="mx-auto max-w-2xl px-6 py-24">
      <h1 className="font-heading text-display text-white">TRACK YOUR ORDER</h1>
      <p className="mt-6 font-body text-sm text-muted">
        Enter the email you used at checkout and the 8-character order number from your
        confirmation email.
      </p>
      <TrackOrderForm />
      <p className="mt-12 font-body text-sm text-muted">
        Want to see all your orders?{" "}
        <Link href="/login" className="text-white underline hover:text-ignition">
          Get a sign-in link
        </Link>{" "}
        and we&apos;ll email you a one-time link to your account.
      </p>
    </div>
  );
}
