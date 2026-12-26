import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { isSignInLinkType, safeReturnPath } from "@/lib/auth/customerSignIn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign in | Motor Element",
  robots: { index: false, follow: false },
  referrer: "same-origin",
};

export default async function ConfirmSignInPage({
  searchParams: pendingSearchParams,
}: {
  searchParams: Promise<{ token_hash?: string; type?: string; next?: string }>;
}) {
  const searchParams = await pendingSearchParams;
  const tokenHash = searchParams.token_hash ?? "";
  const type = searchParams.type;
  const valid = /^[A-Za-z0-9_-]{20,200}$/.test(tokenHash) && isSignInLinkType(type);
  const next = safeReturnPath(searchParams.next);
  const designing = next.startsWith("/product/");

  return (
    <div className="mx-auto max-w-xl px-6 py-24 text-center">
      <h1 className="font-heading text-display text-white">SIGN IN</h1>
      {valid ? (
        <form method="post" action="/api/auth/confirm" className="mt-8">
          <input type="hidden" name="token_hash" value={tokenHash} />
          <input type="hidden" name="type" value={type} />
          <input type="hidden" name="next" value={next} />
          <p className="text-muted">
            {designing
              ? "Sign in to unlock more designs. Then go back to the tab with your design and generate again."
              : "Continue to your Motor Element account."}
          </p>
          <Button type="submit" variant="primary" size="lg" className="mt-8">
            {designing ? "SIGN IN AND KEEP DESIGNING" : "CONTINUE TO MY ACCOUNT"}
          </Button>
        </form>
      ) : (
        <>
          <p className="mt-8 text-muted">This sign-in link is invalid or incomplete.</p>
          <Link href="/login" className="mt-8 inline-block">
            <Button variant="outline">Get a new link</Button>
          </Link>
        </>
      )}
    </div>
  );
}
