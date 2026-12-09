import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { getHomeFaqs } from "@/lib/content/queries";
import { SectionWrapper } from "./SectionWrapper";
import { SectionHeading } from "./SectionHeading";
import { FaqAccordion } from "./FaqAccordion";

export async function FAQSection() {
  const faqs = await getHomeFaqs();
  if (faqs.length === 0) return null;

  return (
    <SectionWrapper>
      <Container size="narrow">
        <SectionHeading eyebrow="SUPPORT" title="FREQUENTLY ASKED" />
        <FaqAccordion items={faqs} name="motorelement-faq" openFirst />
        <p className="mt-8 text-center text-sm text-muted">
          More questions?{" "}
          <Link
            href="/faq"
            className="text-white underline decoration-ignition underline-offset-4 hover:text-ignition"
          >
            See all FAQs
          </Link>
        </p>
      </Container>
    </SectionWrapper>
  );
}
