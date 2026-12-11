import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { FaqAccordion } from "@/components/shop/FaqAccordion";
import { getFaqGroups } from "@/lib/content/queries";
import { resolveTokens } from "@/lib/content/tokens";

export const metadata: Metadata = {
  title: "FAQ — Motor Element",
  description:
    "Answers about designing your custom car tee, print quality, sizing, shipping, returns and payment at Motor Element.",
};

export default async function FaqPage() {
  const groups = await getFaqGroups();
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: groups.flatMap((group) => group.items).map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: resolveTokens(item.answer) },
    })),
  };

  return (
    <div className="bg-void py-16 md:py-24">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <Container size="narrow">
        <SectionLabel>SUPPORT</SectionLabel>
        <h1 className="mt-2 font-heading text-[44px] leading-none text-white md:text-display">
          FREQUENTLY ASKED
        </h1>
        <nav aria-label="FAQ topics" className="mt-8 flex flex-wrap gap-2">
          {groups.map((group) => (
            <a
              key={group.slug}
              href={`#${group.slug}`}
              className="border border-border px-3 py-2 font-sub text-xs font-bold uppercase tracking-widest text-muted transition-colors hover:border-white hover:text-white"
            >
              {group.title}
            </a>
          ))}
        </nav>

        <div className="mt-12 space-y-14">
          {groups.map((group) => (
            <section key={group.slug} id={group.slug} className="scroll-mt-24">
              <h2 className="mb-2 font-mono text-xs uppercase tracking-widest text-ignition">
                {group.title}
              </h2>
              <FaqAccordion items={group.items} name={`faq-${group.slug}`} />
            </section>
          ))}
        </div>

        <div className="mt-16 border border-border bg-obsidian p-6 text-center md:p-8">
          <p className="font-heading text-3xl text-white">STILL STUCK?</p>
          <p className="mt-2 text-sm text-muted">
            Send us a message and we&apos;ll get back to you. Looking for an
            order?{" "}
            <Link href="/track-order" className="text-white underline hover:text-ignition">
              Track it here
            </Link>
            .
          </p>
          <Link
            href="/contact"
            className="mt-5 inline-block bg-ignition px-6 py-3 font-sub text-sm font-bold uppercase tracking-widest text-white transition-colors hover:bg-ignition/90"
          >
            Contact us
          </Link>
        </div>
      </Container>
    </div>
  );
}
