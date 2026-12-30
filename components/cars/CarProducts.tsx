import Image from "next/image";
import { formatPrice, orderCarProducts } from "@/lib/cars/page";
import type { CarImageUrl, CarPage } from "@/lib/cars/model";
import type { Product, ProductType } from "@/types/product";
import { CarProductLink } from "./CarTracking";

const BLANKS: Record<ProductType, { label: string; src: string; artwork: string }> = {
  "t-shirt": {
    label: "T-shirt",
    src: "/images/mockups/t-shirt/front-white-t-shirt.jpg",
    artwork: "left-[34%] top-[24%] h-[37%] w-[32%]",
  },
  hoodie: {
    label: "Hoodie",
    src: "/images/mockups/hoodie/front-white-hoodie.png",
    artwork: "left-[35%] top-[33%] h-[28%] w-[29%]",
  },
  mug: {
    label: "Mug",
    src: "/images/mockups/mug/11oz.png",
    artwork: "left-[25%] top-[25%] h-[50%] w-[37%]",
  },
  poster: {
    label: "Poster",
    src: "/images/mockups/poster/33743-white.jpg",
    artwork: "left-[29%] top-[26%] h-[48%] w-[42%]",
  },
  canvas: {
    label: "Canvas",
    src: "/images/mockups/canvas/101412-white.jpg",
    artwork: "left-[25%] top-[20%] h-[60%] w-[50%]",
  },
};

function BlankWithArtwork({
  type,
  artwork,
  alt,
  sizes,
  unoptimized,
}: {
  type: ProductType;
  artwork: string;
  alt: string;
  sizes: string;
  unoptimized: boolean;
}) {
  const blank = BLANKS[type];
  return (
    <div className="absolute inset-0 flex justify-center bg-white">
      <div role="img" aria-label={alt} className="relative aspect-square h-full shrink-0">
        <Image src={blank.src} alt="" fill sizes={sizes} className="object-contain" />
        <div className={`absolute mix-blend-multiply ${blank.artwork}`}>
          <Image src={artwork} alt="" fill sizes="240px" unoptimized={unoptimized} className="object-contain" />
        </div>
      </div>
    </div>
  );
}

export function CarProducts({
  car,
  products,
  imageUrl,
  preview,
}: {
  car: CarPage;
  products: Product[];
  imageUrl: CarImageUrl;
  preview: boolean;
}) {
  const { cutout, after, products: photos } = car.images;
  const { ordered, hasLead } = orderCarProducts(products, photos);
  const gallery = car.slug === "ford-mustang" || car.slug === "bmw-3-series";
  const pair = !hasLead && ordered.length % 3 === 2;

  return (
    <div
      className={
        gallery
          ? "mt-6 grid gap-7 md:mt-9 md:grid-cols-6 md:gap-6"
          : "mt-6 grid grid-cols-2 gap-x-3.5 gap-y-6 md:mt-9 md:grid-cols-6 md:gap-x-6 md:gap-y-9"
      }
    >
      {ordered.map((product, index) => {
        const { label } = BLANKS[product.type];
        const photo = photos[product.type];
        const apparel = product.type === "t-shirt" || product.type === "hoodie";
        const wide = hasLead && index === 0;
        const span = wide ? "md:col-span-4" : pair && index < 2 ? "md:col-span-3" : "md:col-span-2";
        const fullOnPhone = index === 0 && ordered.length % 2 === 1;
        const sizes = gallery
          ? apparel
            ? "(min-width: 768px) 50vw, 100vw"
            : "(min-width: 768px) 33vw, 100vw"
          : wide
            ? "(min-width: 1280px) 812px, (min-width: 768px) 66vw, 100vw"
            : `(min-width: 1280px) 604px, (min-width: 768px) 50vw, ${fullOnPhone ? "100vw" : "50vw"}`;
        const example = photo ?? (cutout ? undefined : after);
        return (
          <CarProductLink
            key={product.id}
            car={preview ? null : car.slug}
            product={product.slug}
            href={`/product/${product.slug}`}
            className={`group block min-w-0 focus-visible:outline-offset-4 ${gallery ? (apparel ? "md:col-span-3" : "md:col-span-2") : span} ${!gallery && fullOnPhone ? "col-span-2" : ""}`}
          >
            <div
              className={
                gallery
                  ? `relative overflow-hidden bg-carbon ${apparel ? "aspect-[3/2]" : "aspect-square"}`
                  : `relative overflow-hidden bg-carbon md:aspect-auto md:h-[clamp(240px,31vw,392px)] ${fullOnPhone ? "aspect-[3/2]" : "aspect-[10/11]"}`
              }
            >
              {example && (
                <Image
                  src={imageUrl(car, example.src)}
                  alt={photo ? photo.alt : `${car.name} artwork for a ${label.toLowerCase()}`}
                  fill
                  sizes={sizes}
                  unoptimized={preview}
                  className="object-cover duration-300 motion-safe:transition-transform motion-safe:group-hover:scale-[1.025]"
                />
              )}
              {!example && cutout && (
                <BlankWithArtwork
                  type={product.type}
                  artwork={imageUrl(car, cutout.src)}
                  alt={`White ${label.toLowerCase()} with ${car.name} artwork`}
                  sizes={sizes}
                  unoptimized={preview}
                />
              )}
            </div>
            <div className="mt-3.5 flex items-baseline justify-between gap-3 font-heading text-[19px] uppercase leading-tight md:text-2xl">
              <h3 className="text-white">{label}</h3>
              <span className="text-neutral-300">{formatPrice(product.basePrice)}</span>
            </div>
          </CarProductLink>
        );
      })}
    </div>
  );
}
