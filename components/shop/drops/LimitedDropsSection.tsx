import { SectionWrapper } from "@/components/shop/SectionWrapper";
import { SectionHeading } from "@/components/shop/SectionHeading";
import LimitedDropsGrid from "./LimitedDropsGrid";
import type { StorefrontDrop } from "@/types/drop";

export function LimitedDropsSection({ drops }: { drops: StorefrontDrop[] }) {
  if (drops.length === 0) return null;
  return (
    <SectionWrapper bg="obsidian" id="limited">
      <div className="mx-auto max-w-7xl px-6">
        <SectionHeading
          eyebrow="Limited"
          title="LIMITED DROPS"
          subtitle="Your car on a one-off scene, for a short time only. When it's gone, it's gone."
        />
        <LimitedDropsGrid drops={drops} />
      </div>
    </SectionWrapper>
  );
}
