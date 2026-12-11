"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { primaryCtaClass, secondaryCtaClass } from "@/components/shop/homeCta";
import { captureClientError } from "@/lib/observability/client";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
    captureClientError(error, { boundary: "app", digest: error.digest ?? null });
  }, [error]);

  return (
    <section className="bg-void">
      <Container className="flex min-h-[70vh] flex-col items-center justify-center py-20 text-center">
        <SectionLabel>SOMETHING BROKE</SectionLabel>
        <h1 className="mt-3 font-heading text-[64px] leading-none text-white md:text-hero">
          ENGINE STALLED
        </h1>
        <p className="mt-5 max-w-md text-base text-muted">
          Something went wrong loading this page. Try again, and if it keeps
          happening, let us know.
        </p>
        {error.digest && (
          <p className="mt-3 font-mono text-xs text-muted/70">Ref: {error.digest}</p>
        )}
        <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <button type="button" onClick={reset} className={primaryCtaClass}>
            TRY AGAIN
          </button>
          <Link href="/contact" className={secondaryCtaClass}>
            CONTACT US
          </Link>
        </div>
      </Container>
    </section>
  );
}
