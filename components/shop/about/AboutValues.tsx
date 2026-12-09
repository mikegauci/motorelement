import { Container } from "@/components/ui/Container";
import { SectionWrapper } from "@/components/shop/SectionWrapper";
import { SectionHeading } from "@/components/shop/SectionHeading";
import { ContentIcon } from "@/components/shop/ContentIcon";
import type { ContentData } from "@/lib/content/schemas";

export function AboutValues({ content }: { content: ContentData<"about"> }) {
  return (
    <SectionWrapper bg="void">
      <Container>
        <SectionHeading
          eyebrow={content.valuesEyebrow}
          title={content.valuesTitle}
          subtitle={content.valuesSubtitle}
        />
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
          {content.values.map((value, index) => (
            <div
              key={index}
              className="flex flex-col items-center gap-3 text-center transition-transform duration-300 hover:-translate-y-1"
            >
              <div className="text-ignition">
                <ContentIcon name={value.icon} size={28} />
              </div>
              <h3 className="font-sub text-sm font-bold uppercase tracking-widest text-white">
                {value.title}
              </h3>
              <p className="text-sm text-muted">{value.description}</p>
            </div>
          ))}
        </div>
      </Container>
    </SectionWrapper>
  );
}
