import Link from "next/link";
import { StepCard } from "@/components/shop/StepCard";
import { Container } from "@/components/ui/Container";
import { SectionWrapper } from "./SectionWrapper";
import { SectionHeading } from "./SectionHeading";
import {
  PRIMARY_BUILD_HREF,
  PRIMARY_BUILD_LABEL,
  primaryCtaClass,
} from "@/components/shop/homeCta";
import { getContent } from "@/lib/content/queries";

export async function HowItWorksSection() {
  const content = await getContent("how_it_works");

  return (
    <SectionWrapper id="how-it-works" className="scroll-mt-16">
      <Container>
        <SectionHeading eyebrow={content.eyebrow} title={content.title} />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-6">
          {content.steps.map((step, index) => (
            <StepCard
              key={index}
              number={String(index + 1).padStart(2, "0")}
              title={step.title}
              description={step.description}
              icon={step.icon}
            />
          ))}
        </div>

        <div className="mt-8 flex justify-center md:mt-12">
          <Link
            href={PRIMARY_BUILD_HREF}
            className={`${primaryCtaClass} w-full md:w-auto`}
          >
            {PRIMARY_BUILD_LABEL}
          </Link>
        </div>
      </Container>
    </SectionWrapper>
  );
}
