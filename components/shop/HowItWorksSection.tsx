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

const steps = [
  {
    number: "01",
    title: "UPLOAD",
    description:
      "Simply upload a high quality photo of your ride. Our system handles any vehicle and angle.",
    ctaHref: PRIMARY_BUILD_HREF,
  },
  {
    number: "02",
    title: "CUSTOMIZE",
    description:
      "Watch our advanced AI generate multiple design options and styles instantly. Customize and refine your design.",
    ctaHref: PRIMARY_BUILD_HREF,
  },
  {
    number: "03",
    title: "WEAR",
    description:
      "Get your custom apparel shipped directly to your door! Represent your build, everywhere.",
    ctaHref: PRIMARY_BUILD_HREF,
  },
];

export function HowItWorksSection() {
  return (
    <SectionWrapper id="how-it-works" className="scroll-mt-16">
      <Container>
        <SectionHeading eyebrow="PROCESS ARCHITECTURE" title="HOW IT WORKS" />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-6">
          {steps.map((step) => (
            <StepCard key={step.number} {...step} />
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
