import Image from "next/image";
import Link from "next/link";
import { PRIMARY_BUILD_HREF, PRIMARY_BUILD_SLUG, primaryCtaClass, secondaryCtaClass } from "@/components/shop/homeCta";
import { Container } from "@/components/ui/Container";
import { CARS_PATH, withArticle, type CarImage, type CarImageUrl, type CarPage } from "@/lib/cars/model";
import { formatPrice } from "@/lib/cars/page";
import { GIFTS_PATH } from "@/lib/shop/giftIdeas";
import type { Product } from "@/types/product";
import { CarProductLink, CarPageVisit } from "./CarTracking";
import { GenerationGuide, hasGenerationGuide } from "./GenerationGuide";
import { CarProducts } from "./CarProducts";
import { CarDisclaimer, CarTile } from "./CarTiles";

const MORE_CARS = 4;
const SQUARE_PHOTO_RATIO = 1.2;
const sectionTitle = "text-balance font-heading text-[38px] uppercase leading-none text-white md:text-5xl";

function PairImage({
  src,
  image,
  caption,
  unoptimized,
}: {
  src: string;
  image: CarImage;
  caption: string;
  unoptimized: boolean;
}) {
  return (
    <figure>
      <div className="relative aspect-[4/3] overflow-hidden bg-carbon">
        <Image
          src={src}
          alt={image.alt}
          fill
          priority
          sizes="(min-width: 1280px) 612px, (min-width: 768px) 50vw, 100vw"
          unoptimized={unoptimized}
          className="object-cover"
        />
      </div>
      <figcaption className="mt-2.5 text-sm text-neutral-400">{caption}</figcaption>
    </figure>
  );
}

export function CarView({
  car,
  products,
  others,
  imageUrl,
  preview = false,
}: {
  car: CarPage;
  products: Product[];
  others: CarPage[];
  imageUrl: CarImageUrl;
  preview?: boolean;
}) {
  const { before, after, gift } = car.images;
  const gallery = hasGenerationGuide(car.slug);
  const studioPair = before?.src === "/images/cars/bmw-studio.webp" || before?.src === "/images/cars/civic-studio.webp";
  const tee = products.find(({ type }) => type === "t-shirt");
  const giftImage = gift ?? after;
  const giftShape =
    giftImage && giftImage.width / giftImage.height < SQUARE_PHOTO_RATIO ? "aspect-square" : "aspect-[3/2]";

  return (
    <Container className="pb-12 pt-7">
      {!preview && <CarPageVisit key={car.slug} car={car.slug} />}
      <nav aria-label="Breadcrumb" className="text-sm text-neutral-400">
        <ol className="flex flex-wrap gap-2">
          <li>
            <Link href={CARS_PATH} className="hover:text-white">
              Cars
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li aria-current="page">{car.name}</li>
        </ol>
      </nav>

      <div className="mt-5 grid gap-5 md:grid-cols-[1.15fr_1fr] md:items-end md:gap-14">
        <h1 className="text-balance break-words font-heading text-[46px] uppercase leading-none text-white lg:text-7xl">
          {gallery && "Custom "}
          {car.name} shirts and gifts
        </h1>
        <div>
          <p className="max-w-[540px] leading-relaxed text-neutral-300">{car.intro}</p>
          <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-5">
            <CarProductLink
              car={preview ? null : car.slug}
              product={PRIMARY_BUILD_SLUG}
              href={PRIMARY_BUILD_HREF}
              className={primaryCtaClass}
            >
              {gallery ? "Design a T-shirt" : "Create yours"}
            </CarProductLink>
            {tee && <span className="text-sm text-neutral-400">T-shirts from {formatPrice(tee.basePrice)}</span>}
          </div>
        </div>
      </div>

      {gallery && (
        <nav aria-label={`${car.short_name} page`} className="mt-4 flex flex-wrap gap-x-6 text-sm font-semibold text-white">
          <a className="inline-flex min-h-11 items-center underline underline-offset-4" href="#car-products">
            Shop all products
          </a>
          <a className="inline-flex min-h-11 items-center underline underline-offset-4" href="#car-generations">
            Photo tips by year
          </a>
        </nav>
      )}
      <div className={gallery ? "mt-3 grid grid-cols-2 gap-2" : "mt-6 grid gap-5 md:mt-9 md:grid-cols-2 md:gap-2"}>
        {before && (
          <PairImage src={imageUrl(car, before.src)} image={before} caption={studioPair ? "The Studio cutout" : "The photo"} unoptimized={preview} />
        )}
        {after && (
          <PairImage
            src={imageUrl(car, after.src)}
            image={after}
            caption={studioPair ? "The finished design" : "The artwork made from it"}
            unoptimized={preview}
          />
        )}
      </div>

      {products.length > 0 && (
        <section aria-labelledby="car-products" className="mt-14 md:mt-[88px]">
          <h2 id="car-products" className={`${sectionTitle} scroll-mt-24`}>
            {gallery ? `Choose your ${car.short_name} gift` : `Put your ${car.short_name} on it`}
          </h2>
          <CarProducts gallery={gallery} car={car} products={products} imageUrl={imageUrl} preview={preview} />
          <p className="mt-6 text-sm text-white/60">Prices are in US dollars, before shipping.</p>
        </section>
      )}

      {gallery ? (
        <GenerationGuide car={car} />
      ) : (
        car.generations.length > 0 && (
          <section
            aria-labelledby="car-generations"
            className="mt-14 grid gap-5 border-t border-border pt-12 md:mt-[88px] md:grid-cols-[1fr_2fr] md:gap-14"
          >
            <div>
              <h2 id="car-generations" className={sectionTitle}>
                Which {car.short_name} is yours?
              </h2>
              <p className="mt-4 leading-relaxed text-neutral-300">
                We draw the car in your photo, so any generation works, stock or modified.
              </p>
            </div>
            <dl className="min-w-0">
              {car.generations.map(({ name, tip }, index) => (
                <div
                  key={`${name}-${index}`}
                  className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-4 border-b border-border py-[18px] md:grid-cols-[180px_minmax(0,1fr)] md:gap-x-5"
                >
                  <dt className="break-words font-heading text-xl leading-tight text-white md:text-2xl">{name}</dt>
                  <dd className="leading-relaxed text-neutral-300">{tip}</dd>
                </div>
              ))}
            </dl>
          </section>
        )
      )}

      <section
        aria-labelledby="car-gifts"
        className="mt-14 grid gap-6 md:mt-[88px] md:grid-cols-2 md:items-center md:gap-14"
      >
        {giftImage && (
          <div className={`relative overflow-hidden bg-carbon ${giftShape}`}>
            <Image
              src={imageUrl(car, giftImage.src)}
              alt={giftImage.alt}
              fill
              sizes="(min-width: 1280px) 588px, (min-width: 768px) 50vw, 100vw"
              unoptimized={preview}
              className="object-cover"
            />
          </div>
        )}
        <div>
          <h2 id="car-gifts" className={sectionTitle}>
            {gallery ? `${car.name} gift ideas` : `Buying for ${withArticle(car.short_name)} owner?`}
          </h2>
          <p className="mt-4 max-w-[500px] leading-relaxed text-neutral-300">{car.gift_copy}</p>
          <Link href={GIFTS_PATH} className={`${secondaryCtaClass} mt-5 w-full sm:w-auto`}>
            See gift ideas
          </Link>
        </div>
      </section>

      {others.length > 0 && (
        <section aria-labelledby="more-cars" className="mt-14 md:mt-[88px]">
          <h2 id="more-cars" className={sectionTitle}>
            More cars
          </h2>
          <div className="mt-6 grid grid-cols-2 gap-x-3.5 gap-y-6 md:mt-8 md:grid-cols-4 md:gap-4">
            {others.slice(0, MORE_CARS).map((other) => (
              <CarTile
                key={other.id}
                car={{ ...other, after: other.images.after }}
                headingLevel="h3"
                headingClass="mt-3 text-[23px] md:text-2xl"
                imageClass="aspect-[4/3]"
                sizes="(min-width: 1280px) 296px, (min-width: 768px) 25vw, 50vw"
              />
            ))}
          </div>
          {others.length > MORE_CARS && (
            <Link
              href={CARS_PATH}
              className="mt-8 inline-flex min-h-11 items-center text-white underline underline-offset-4"
            >
              See all cars
            </Link>
          )}
        </section>
      )}

      <CarDisclaimer />
    </Container>
  );
}
