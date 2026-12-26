import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { CARS_PATH } from "@/lib/cars/path";
import type { CarSummary } from "@/lib/cars/promoted";
import { CarTile } from "./CarTiles";

const HOME_CARS = 5;

export function HomeCars({ cars }: { cars: CarSummary[] }) {
  if (cars.length === 0) return null;
  return (
    <section aria-labelledby="home-cars" className="bg-void pt-10 md:pt-16">
      <Container>
        <div className="mb-5 flex items-center justify-between gap-2">
          <h2 id="home-cars" className="font-heading text-2xl md:text-4xl">
            Find your car
          </h2>
          <Link
            href={CARS_PATH}
            className="flex min-h-11 items-center gap-2 font-sub text-sm font-bold uppercase tracking-widest text-redline"
          >
            See all cars <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
        <ul className="-mx-6 flex snap-x snap-mandatory scroll-px-6 gap-3 overflow-x-auto px-6 pb-2 md:gap-5">
          {cars.slice(0, HOME_CARS).map((car) => (
            <li key={car.slug} className="w-[62%] shrink-0 snap-start sm:w-[36%] md:w-auto md:min-w-0 md:flex-1">
              <CarTile
                car={car}
                headingLevel="h3"
                headingClass="mt-2.5 text-lg"
                imageClass="aspect-[4/3]"
                sizes="(min-width: 1280px) 230px, (min-width: 768px) 20vw, (min-width: 640px) 36vw, 62vw"
              />
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
