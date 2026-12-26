import Image from "next/image";
import Link from "next/link";
import { carPath, publicCarImageUrl } from "@/lib/cars/model";
import type { CarSummary } from "@/lib/cars/promoted";

export function CarTile({
  car,
  sizes,
  headingLevel: Heading = "h2",
  headingClass,
  imageClass,
  note,
  priority = false,
}: {
  car: Pick<CarSummary, "slug" | "name" | "after">;
  sizes: string;
  headingLevel?: "h2" | "h3";
  headingClass: string;
  imageClass: string;
  note?: string;
  priority?: boolean;
}) {
  const { after } = car;
  if (!after) return null;
  return (
    <Link href={carPath(car.slug)} className="group block min-w-0 focus-visible:outline-offset-4">
      <div className={`relative overflow-hidden bg-carbon ${imageClass}`}>
        <Image
          src={publicCarImageUrl(car, after.src)}
          alt={after.alt}
          fill
          priority={priority}
          sizes={sizes}
          className="object-cover duration-300 motion-safe:transition-transform motion-safe:group-hover:scale-[1.025]"
        />
      </div>
      <Heading className={`break-words font-heading uppercase leading-none text-white ${headingClass}`}>{car.name}</Heading>
      {note && <p className="mt-2 hidden text-[15px] text-neutral-400 md:block">{note}</p>}
    </Link>
  );
}

export function CarDisclaimer() {
  return (
    <p className="mt-16 border-t border-border pt-7 text-[13px] leading-relaxed text-white/60 md:mt-24">
      Car names are used only to describe the vehicles in our customers&apos; photos. Motor Element is not affiliated with
      or endorsed by any car manufacturer.
    </p>
  );
}
