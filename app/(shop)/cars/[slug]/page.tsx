import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CarView } from "@/components/cars/CarView";
import { CARS_PATH, carPath, publicCarImageUrl, type CarPage } from "@/lib/cars/model";
import { carProducts, otherCars } from "@/lib/cars/page";
import { publishedCar, publishedCars } from "@/lib/cars/queries";
import { siteUrl } from "@/lib/email/layout";
import { pageMetadata } from "@/lib/seo/metadata";
import { breadcrumbJsonLd, collectionPageJsonLd, serializeJsonLd } from "@/lib/seo/structuredData";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

async function currentCar({ params }: Props): Promise<CarPage> {
  const car = await publishedCar((await params).slug);
  if (!car) notFound();
  return car;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const car = await currentCar(props);
  const { after } = car.images;
  return pageMetadata({
    path: carPath(car.slug),
    title: car.seo_title,
    description: car.seo_description,
    image: after && { ...after, url: publicCarImageUrl(car, after.src) },
  });
}

export default async function CarPageRoute(props: Props) {
  const [car, cars, products] = await Promise.all([currentCar(props), publishedCars(), carProducts()]);
  const { after } = car.images;
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbJsonLd([
        { name: "Home", path: "/" },
        { name: "Cars", path: CARS_PATH },
        { name: car.name, path: carPath(car.slug) },
      ]),
      collectionPageJsonLd({
        name: `${car.name} shirts and gifts`,
        description: car.seo_description,
        path: carPath(car.slug),
        image: after && `${siteUrl()}${publicCarImageUrl(car, after.src)}`,
        items: products.map((product) => ({ name: product.name, path: `/product/${product.slug}` })),
      }),
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(graph) }} />
      <CarView car={car} products={products} others={otherCars(cars, car)} imageUrl={publicCarImageUrl} />
    </>
  );
}
