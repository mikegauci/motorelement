import type { Metadata } from "next";
import Link from "next/link";
import { CarDisclaimer, CarTile } from "@/components/cars/CarTiles";
import { PRIMARY_BUILD_HREF, primaryCtaClass } from "@/components/shop/homeCta";
import { Container } from "@/components/ui/Container";
import { CARS_PATH, carPath, publicCarImageUrl } from "@/lib/cars/model";
import { publishedCars } from "@/lib/cars/queries";
import { pageMetadata } from "@/lib/seo/metadata";
import { breadcrumbJsonLd, collectionPageJsonLd, serializeJsonLd } from "@/lib/seo/structuredData";

export const dynamic = "force-dynamic";

const TITLE = "Find Your Car | Custom Car Shirts & Gifts | Motor Element";
const DESCRIPTION =
  "Browse custom car artwork by model, then make your own from a photo of your car. T-shirts, hoodies, mugs, posters and canvas prints.";

export async function generateMetadata(): Promise<Metadata> {
  const [first] = await publishedCars();
  const after = first?.images.after;
  const metadata = pageMetadata({
    path: CARS_PATH,
    title: TITLE,
    description: DESCRIPTION,
    image: after && { ...after, url: publicCarImageUrl(first, after.src) },
  });
  return first ? metadata : { ...metadata, robots: { index: false, follow: true } };
}

export default async function CarsPage() {
  const cars = await publishedCars();
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbJsonLd([
        { name: "Home", path: "/" },
        { name: "Cars", path: CARS_PATH },
      ]),
      collectionPageJsonLd({
        name: "Find your car",
        description: DESCRIPTION,
        path: CARS_PATH,
        items: cars.map((car) => ({ name: car.name, path: carPath(car.slug) })),
      }),
    ],
  };

  return (
    <Container className="pb-12 pt-7 md:pt-12">
      {cars.length > 0 && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(graph) }} />
      )}
      <div className="grid gap-5 md:grid-cols-[1.15fr_1fr] md:items-end md:gap-14">
        <h1 className="font-heading text-[46px] uppercase leading-none text-white lg:text-7xl">Find your car</h1>
        <p className="max-w-[540px] leading-relaxed text-neutral-300">
          {cars.length > 0
            ? "Every design here started as a photo of somebody's car. Pick yours to see how it could look, then make one from your own photo."
            : "Send us a photo of your car and we'll turn it into artwork you can wear, drink from or hang in the garage."}
        </p>
      </div>
      <div className="mt-7 grid grid-cols-2 gap-x-3.5 gap-y-7 md:mt-11 md:gap-x-6 md:gap-y-10 lg:grid-cols-3">
        {cars.map((car, index) => (
          <CarTile
            key={car.id}
            car={{ ...car, after: car.images.after }}
            note="Shirts, hoodies, mugs and wall art"
            priority={index < 3}
            headingClass="mt-2.5 text-[23px] md:mt-4 md:text-[32px]"
            imageClass="aspect-square md:aspect-[4/3]"
            sizes="(min-width: 1280px) 395px, (min-width: 1024px) 33vw, 50vw"
          />
        ))}
        <div className="flex aspect-square min-w-0 flex-col items-start justify-center self-start border border-border bg-obsidian p-3.5 md:aspect-[4/3] md:p-6 xl:p-8">
          <h2 className="font-heading text-[26px] uppercase leading-none text-white md:text-4xl xl:text-[42px]">
            Don&apos;t see your car?
          </h2>
          <p className="mt-3.5 hidden leading-relaxed text-neutral-300 md:block">
            We can draw any make, model or year. All you need is a photo.
          </p>
          <Link href={PRIMARY_BUILD_HREF} className={`${primaryCtaClass} mt-4 w-full max-md:px-2 md:mt-5 md:w-auto`}>
            Use my photo
          </Link>
        </div>
      </div>
      <CarDisclaimer />
    </Container>
  );
}
