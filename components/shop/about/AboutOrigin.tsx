import { Container } from "@/components/ui/Container";
import { SectionWrapper } from "@/components/shop/SectionWrapper";
import { SectionHeading } from "@/components/shop/SectionHeading";
import type { ContentData } from "@/lib/content/schemas";

export function AboutOrigin({ content }: { content: ContentData<"about"> }) {
  const paragraphs = content.originBody
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  return (
    <SectionWrapper id="origin" bg="void">
      <Container size="narrow" className="animate-about-fade-up">
        <SectionHeading
          eyebrow={content.originEyebrow}
          title={content.originTitle}
        />
        <div className="space-y-6 text-base leading-relaxed text-muted">
          {paragraphs.map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </div>
      </Container>
    </SectionWrapper>
  );
}
