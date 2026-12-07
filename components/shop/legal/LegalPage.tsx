import type { ReactNode } from "react";
import { Container } from "@/components/ui/Container";
import { SectionLabel } from "@/components/ui/SectionLabel";

export function LegalPage({
  eyebrow,
  title,
  intro,
  updated,
  children,
}: {
  eyebrow: string;
  title: string;
  intro?: ReactNode;
  updated?: string;
  children: ReactNode;
}) {
  return (
    <div className="bg-void py-16 md:py-24">
      <Container size="narrow">
        <SectionLabel>{eyebrow}</SectionLabel>
        <h1 className="mt-2 font-heading text-[44px] leading-none text-white md:text-display">
          {title}
        </h1>
        {updated && (
          <p className="mt-4 font-mono text-xs uppercase tracking-widest text-muted">
            Last updated {updated}
          </p>
        )}
        {intro && (
          <div className="mt-6 text-base leading-relaxed text-white/80">{intro}</div>
        )}
        <div className="mt-10 space-y-10 border-t border-border pt-10">{children}</div>
      </Container>
    </div>
  );
}

export function LegalSection({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="font-sub text-lg font-bold uppercase tracking-widest text-white">
        {title}
      </h2>
      <div className="mt-4 space-y-4 text-sm leading-relaxed text-muted [&_a]:text-white [&_a]:underline [&_a]:decoration-ignition [&_a]:underline-offset-4 hover:[&_a]:text-ignition [&_li]:pl-1 [&_strong]:text-white [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

export function ToConfirm({ children }: { children: ReactNode }) {
  return (
    <mark className="rounded-sm bg-amber-400/15 px-1 font-mono text-[12px] text-amber-300">
      [TO CONFIRM: {children}]
    </mark>
  );
}
