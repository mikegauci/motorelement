import { SectionLabel } from "@/components/ui/SectionLabel";

interface SectionHeadingProps {
  eyebrow: string;
  title: string;
  subtitle?: string;
}

export function SectionHeading({ eyebrow, title, subtitle }: SectionHeadingProps) {
  return (
    <div className="mb-8 text-center md:mb-12">
      <SectionLabel>{eyebrow}</SectionLabel>
      <h2 className="mt-2 font-heading text-[40px] leading-none text-white md:text-display">{title}</h2>
      {subtitle && (
        <p className="mx-auto mt-3 max-w-lg text-[15px] text-muted md:mt-4 md:text-base">{subtitle}</p>
      )}
    </div>
  );
}
