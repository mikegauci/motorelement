import Link from "next/link";
import { primaryCtaClass } from "@/components/shop/homeCta";
import { Container } from "@/components/ui/Container";

export default function SharedDesignNotFound() {
  return (
    <section className="bg-void">
      <Container className="flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
        <h1 className="text-balance font-heading text-[46px] uppercase leading-none text-white md:text-[68px]">
          This artwork isn&apos;t shared any more
        </h1>
        <p className="mt-5 max-w-md text-base text-neutral-300">
          The link was removed or typed wrong. You can still have your own car drawn.
        </p>
        <Link href="/products" className={`${primaryCtaClass} mt-8`}>
          Make yours
        </Link>
      </Container>
    </section>
  );
}
