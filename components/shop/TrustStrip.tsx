import { Container } from "@/components/ui/Container";
import { ContentIcon } from "@/components/shop/ContentIcon";
import { getContent } from "@/lib/content/queries";

export async function TrustStrip() {
  const { items } = await getContent("trust_strip");

  return (
    <section className="border-y border-border bg-obsidian py-8 md:py-12">
      <Container>
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4 md:gap-8">
          {items.map((prop, index) => (
            <div key={index} className="flex flex-col items-center gap-3 text-center">
              <div className="text-ignition">
                <ContentIcon name={prop.icon} size={28} />
              </div>
              <h3 className="font-sub text-xs font-bold uppercase tracking-widest text-white md:text-sm">
                {prop.title}
              </h3>
              <p className="text-[13px] text-muted md:text-sm">{prop.description}</p>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}
