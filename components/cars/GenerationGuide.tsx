import Image from "next/image";
import { Camera } from "lucide-react";
import type { CarPage } from "@/lib/cars/model";

// Match by model, so reordering or adding a row in the editor cannot swap cars.
const mustangExamples = new Map([
  ["Classic", ["classic", "Light blue Mustang California Special at sunset"]],
  ["Fox Body", ["fox", "Red Fox Body drawn from the rear corner under palm trees"]],
  ["SN95", ["sn95", "Maroon SN95 Mustang on Ocean Drive"]],
  ["S197", ["s197", "White and green S197 Mustang on a forest road"]],
  ["S550", ["s550", "White S550 Mustang against the Las Vegas skyline"]],
  ["S650", ["s650", "Blue S650 Mustang with a mountain backdrop"]],
]);

const bmwExamples = new Map([
  ["E30", ["e30", "Silver BMW E30 below alpine peaks"]],
  ["E36", ["e36", "White BMW E36 sedan under purple and pink sunset palms"]],
  ["E46", ["e46", "Silver BMW E46 M3 at a racetrack"]],
  ["E90–E93", ["e92", "Blue BMW E92 coupe on a neon grid beneath a pink sun"]],
  ["F30–F31", ["f30", "White BMW F30 sedan by the beach"]],
  ["G20–G21 & G80", ["g80", "Green BMW G80 M3 on a forest road"]],
]);

const corvetteExamples = new Map([
  ["C2", ["c2", "Blue Corvette Sting Ray in front of the US flag"]],
  ["C5", ["c5", "Dark green C5 Corvette against a striped sunset and palm trees"]],
  ["C6", ["c6", "Silver C6 Corvette below the New York skyline"]],
  ["C7", ["c7", "Purple C7 Corvette on the Las Vegas Strip"]],
  ["C8", ["c8", "Red C8 Corvette beside a Miami lifeguard tower"]],
]);

const civicExamples = new Map([
  ["EF", ["ef", "Red EF Civic in profile below Mount Fuji"]],
  ["EG", ["eg", "Teal EG Civic by the red bridge in Eternal Path"]],
  ["EK", ["ek", "Red and black EK track Civic under cherry blossoms"]],
  ["EP3", ["ep3", "White EP3 Civic facing forward with a Honda badge in the upper left corner"]],
  ["Eighth and ninth", ["fn2", "Red FN2 Civic beneath the Daikouku interchange"]],
  ["Tenth", ["fk8", "Black FK8 Civic Type R on a winding mountain road"]],
  ["Eleventh", ["sedan", "Light blue Civic sedan against a Retrowave sunset"]],
]);

const camaroExamples = new Map([
  ["First generation", ["first", "Blue Camaro with a black roof in front of the US flag"]],
  ["Second generation", ["second", "Yellow Camaro beside the beach in Miami"]],
  ["Third generation", ["third", "Red Camaro against a Retrowave sunset and palm trees"]],
  ["Fourth generation", ["fourth", "White Camaro under the lights of Las Vegas"]],
  ["Fifth generation", ["fifth", "Black Camaro with white stripes against the New York skyline"]],
  ["Sixth generation", ["sixth", "Blue Camaro with a white Chevrolet bowtie in the upper left corner"]],
]);

const guides = new Map([
  ["ford-mustang", { prefix: "mustang", examples: mustangExamples }],
  ["bmw-3-series", { prefix: "bmw", examples: bmwExamples }],
  ["chevrolet-corvette", { prefix: "corvette", examples: corvetteExamples }],
  ["honda-civic", { prefix: "civic", examples: civicExamples }],
  ["chevrolet-camaro", { prefix: "camaro", examples: camaroExamples }],
]);

export function hasGenerationGuide(slug: string) {
  return guides.has(slug);
}

export function GenerationGuide({ car }: { car: CarPage }) {
  const guide = guides.get(car.slug);
  if (!guide) return null;
  const { examples, prefix } = guide;
  return (
    <section
      aria-labelledby="car-generations"
      className="mt-16 scroll-mt-24 grid gap-6 border-t border-border pt-12 lg:mt-24 lg:grid-cols-[1fr_2fr] lg:gap-16"
    >
      <div className="self-start lg:sticky lg:top-28">
        <h2 id="car-generations" className="font-heading text-[38px] uppercase leading-none text-white md:text-5xl">
          {car.short_name} photo tips by generation
        </h2>
        <p className="mt-4 leading-relaxed text-neutral-300">
          Find your model year for a suggested angle. Any generation works, even if you’ve changed the wheels, paint or
          bodywork.
        </p>
        <a
          href="#car-products"
          className="mt-4 inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-4 hover:text-neutral-300"
        >
          Choose a product ↑
        </a>
      </div>
      <dl>
        {car.generations.map(({ name, tip }, index) => {
          const [model, years] = name.split(" · ");
          const example = examples.get(model);
          return (
            <div
              key={name + index}
              className="grid grid-cols-[28%_1fr] items-center gap-x-4 border-b border-border py-5 first:pt-0 sm:grid-cols-[144px_1fr] sm:gap-x-7"
            >
              <dt className="col-start-2 self-end">
                <span className="block font-heading text-2xl uppercase leading-tight text-white sm:text-3xl">
                  {model}
                </span>
                {years && <span className="text-sm font-semibold tabular-nums text-neutral-400">{years}</span>}
              </dt>
              <dd className="col-start-2 mt-1 self-start text-[15px] leading-relaxed text-neutral-300 sm:text-base">
                {tip}
              </dd>
              <dd className="col-start-1 row-start-1 row-span-2 grid aspect-square place-items-center overflow-hidden bg-carbon">
                {example ? (
                  <Image
                    src={`/images/cars/${prefix}-${example[0]}.webp`}
                    width={144}
                    height={144}
                    alt={example[1]}
                    className="w-full"
                  />
                ) : (
                  <Camera aria-hidden size={38} strokeWidth={1.3} className="text-neutral-400" />
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
