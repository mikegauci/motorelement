import Link from "next/link";
import { CARS_PATH, carPath } from "@/lib/cars/path";
import type { CarSummary } from "@/lib/cars/promoted";

const MAX_LINKS = 10;
const chipClass =
  "inline-flex min-h-11 items-center border px-4 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

export function CarLinks({
  cars,
  title,
  text,
  className = "",
}: {
  cars: CarSummary[];
  title: string;
  text: string;
  className?: string;
}) {
  if (cars.length === 0) return null;
  return (
    <section aria-labelledby="cars-by-model" className={className}>
      <h2 id="cars-by-model" className="text-balance font-heading text-3xl uppercase leading-none text-white md:text-4xl">
        {title}
      </h2>
      <p className="mt-3 max-w-xl leading-relaxed text-neutral-300">{text}</p>
      <ul className="mt-5 flex flex-wrap gap-2.5">
        {cars.slice(0, MAX_LINKS).map((car) => (
          <li key={car.slug}>
            <Link href={carPath(car.slug)} className={`${chipClass} border-border bg-carbon text-white hover:border-white/40`}>
              {car.name}
            </Link>
          </li>
        ))}
        <li>
          <Link href={CARS_PATH} className={`${chipClass} border-transparent text-white underline underline-offset-4`}>
            See all cars
          </Link>
        </li>
      </ul>
    </section>
  );
}
