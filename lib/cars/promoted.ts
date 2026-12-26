import { unstable_cache } from "next/cache";
import type { CarImage, CarPage } from "./model";
import { isCarSlug } from "./path";
import { publishedCars } from "./queries";

export const CARS_TAG = "car-pages";
const MIN_PROMOTED_CARS = 5;
const CHECKOUT_LOOKUP_MS = 1500;

export type CarSummary = Pick<CarPage, "slug" | "name" | "short_name"> & { after?: CarImage };

const cachedCars = unstable_cache(
  async (): Promise<CarSummary[]> =>
    (await publishedCars()).map(({ slug, name, short_name, images }) => ({ slug, name, short_name, after: images.after })),
  ["car-summaries"],
  { tags: [CARS_TAG], revalidate: 3600 }
);

export async function promotedCars(): Promise<CarSummary[]> {
  try {
    const cars = await cachedCars();
    return cars.length >= MIN_PROMOTED_CARS ? cars : [];
  } catch (error) {
    console.error("[cars] links hidden", error);
    return [];
  }
}

export async function carForCheckout(value: unknown): Promise<string | null> {
  if (!isCarSlug(value)) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const cars = await Promise.race([
      cachedCars(),
      new Promise<CarSummary[]>((resolve) => {
        timer = setTimeout(() => resolve([]), CHECKOUT_LOOKUP_MS);
      }),
    ]);
    return cars.some(({ slug }) => slug === value) ? value : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
