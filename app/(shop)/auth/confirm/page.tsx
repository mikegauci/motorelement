import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { isSignInLinkType, safeAccountPath } from "@/lib/auth/customerSignIn";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign in | Motor Element",
  robots: { index: false, follow: false },
};

export default function ConfirmSignInPage({
  searchParams,
}: {
  searchParams: { token_hash?: string; type?: string; next?: string };
}) {
  const tokenHash = searchParams.token_hash ?? "";
  const type = searchParams.type;
  const valid = /^[A-Za-z0-9_-]{20,200}$/.test(tokenHash) && isSignInLinkType(type);

  return (
    <div className="mx-auto max-w-xl px-6 py-24 text-center">
      <h1 className="font-heading text-display text-white">SIGN IN</h1>
      {valid ? (
        <form method="post" action="/api/auth/confirm" className="mt-8">
          <input type="hidden" name="token_hash" value={tokenHash} />
          <input type="hidden" name="type" value={type} />
          <input type="hidden" name="next" value={safeAccountPath(searchParams.next)} />
          <p className="text-muted">Continue to your Motor Element account.</p>
          <Button type="submit" variant="primary" size="lg" className="mt-8">
            CONTINUE TO MY ACCOUNT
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
