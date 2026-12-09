import Image from "next/image";
import { Container } from "@/components/ui/Container";
import { SectionWrapper } from "@/components/shop/SectionWrapper";
import { SectionHeading } from "@/components/shop/SectionHeading";
import { ContentIcon } from "@/components/shop/ContentIcon";
import type { ContentData } from "@/lib/content/schemas";

export function AboutCraft({ content }: { content: ContentData<"about"> }) {
  return (
    <SectionWrapper bg="obsidian">
      <Container>
        <SectionHeading
          eyebrow={content.craftEyebrow}
          title={content.craftTitle}
          subtitle={content.craftSubtitle}
        />

        <div className="grid grid-cols-1 gap-10 md:grid-cols-2 md:gap-16">
          {content.craftPaths.map((path, index) => (
            <div
              key={index}
              className="group flex flex-col gap-4 transition-transform duration-300 hover:-translate-y-1"
            >
              <div className="flex h-12 w-12 items-center justify-center border border-border bg-carbon text-ignition transition-colors duration-300 group-hover:border-ignition group-hover:text-white">
                <ContentIcon name={path.icon} size={24} />
              </div>
              <h3 className="font-heading text-3xl text-white md:text-4xl">
                {path.title}
              </h3>
              <p className="max-w-md text-base leading-relaxed text-muted">
                {path.description}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-14 grid grid-cols-1 gap-4 md:mt-16 md:grid-cols-2">
          <div className="relative aspect-[4/3] overflow-hidden bg-carbon">
            <Image
              src="/images/gallery/builds/supra-before-1.jpg"
              alt="Car photo before custom artwork"
              fill
              sizes="(max-width: 768px) 100vw, 50vw"
              className="object-cover transition-transform duration-500 hover:scale-105"
            />
            <span className="absolute bottom-4 left-4 font-mono text-xs uppercase tracking-widest text-white/80">
              Your photo
            </span>
          </div>
          <div className="relative aspect-[4/3] overflow-hidden bg-carbon">
            <Image
              src="/images/gallery/builds/supra-after.jpg"
              alt="Custom generated car artwork"
              fill
              sizes="(max-width: 768px) 100vw, 50vw"
              className="object-cover transition-transform duration-500 hover:scale-105"
            />
            <span className="absolute bottom-4 left-4 font-mono text-xs uppercase tracking-widest text-white/80">
              Your art
            </span>
          </div>
        </div>
      </Container>
    </SectionWrapper>
  );
}
