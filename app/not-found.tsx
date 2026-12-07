import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { SectionLabel } from "@/components/ui/SectionLabel";
import {
  PRIMARY_BUILD_HREF,
  PRIMARY_BUILD_LABEL,
  primaryCtaClass,
  secondaryCtaClass,
} from "@/components/shop/homeCta";

export const metadata: Metadata = {
  title: "Page not found — Motor Element",
};

export default function NotFound() {
  return (
    <section className="bg-void">
      <Container className="flex min-h-[70vh] flex-col items-center justify-center py-20 text-center">
        <SectionLabel>ERROR 404</SectionLabel>
        <h1 className="mt-3 font-heading text-[64px] leading-none text-white md:text-hero">
          WRONG TURN
        </h1>
        <p className="mt-5 max-w-md text-base text-muted">
          This page doesn&apos;t exist or has moved. Head back to the shop or
          start designing a tee of your own car.
        </p>
        <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <Link href={PRIMARY_BUILD_HREF} className={primaryCtaClass}>
            {PRIMARY_BUILD_LABEL}
          </Link>
          <Link href="/" className={secondaryCtaClass}>
            BACK TO HOME
          </Link>
        </div>
      </Container>
    </section>
  );
}
