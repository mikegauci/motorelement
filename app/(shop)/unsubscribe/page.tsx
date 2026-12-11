import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { verifyUnsubscribeToken } from "@/lib/marketing/unsubscribeToken";
import UnsubscribeForm from "@/components/shop/UnsubscribeForm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Unsubscribe | Motor Element",
  robots: { index: false, follow: false },
};

function maskEmail(email: string) {
  const [local, domain] = email.split("@");
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"•".repeat(Math.min(4, Math.max(1, local.length - visible.length)))}@${domain}`;
}

export default function UnsubscribePage({
  searchParams,
}: {
  searchParams: { e?: string; t?: string };
}) {
  const email = verifyUnsubscribeToken(searchParams.e, searchParams.t);

  return (
    <div className="mx-auto max-w-xl px-6 py-24 text-center">
      <h1 className="font-heading text-display text-white">Email preferences</h1>
      {email ? (
        <UnsubscribeForm
          maskedEmail={maskEmail(email)}
          query={new URLSearchParams({ e: searchParams.e ?? "", t: searchParams.t ?? "" }).toString()}
        />
      ) : (
        <>
          <p className="mt-8 text-muted">
            This unsubscribe link is invalid or incomplete. Use the link from your most recent
            email, or reply to any of our emails and we&apos;ll remove you.
          </p>
          <Link href="/" className="mt-8 inline-block">
            <Button variant="outline">Back to the shop</Button>
          </Link>
        </>
      )}
    </div>
  );
}
