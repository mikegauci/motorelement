import { getDropProductIds } from "@/lib/supabase/queries/drops";
import { getActiveProducts } from "@/lib/supabase/queries/products";
import { PRODUCT_TYPES, type Product } from "@/types/product";
import type { CarPage } from "./model";

const WIDE_PHOTO_RATIO = 1.3;

export async function carProducts() {
  const [{ data: products }, { data: drops }] = await Promise.all([getActiveProducts(), getDropProductIds()]);
  return (products ?? []).filter((product) => !drops?.has(product.id));
}

export function otherCars(cars: CarPage[], current: Pick<CarPage, "id">) {
  const index = cars.findIndex(({ id }) => id === current.id);
  return [...cars.slice(index + 1), ...cars.slice(0, Math.max(index, 0))];
}

export function orderCarProducts(products: Product[], photos: CarPage["images"]["products"]) {
  const ordered = PRODUCT_TYPES.flatMap((type) => products.find((product) => product.type === type) ?? []);
  const lead = ordered.find(({ type }) => {
    const photo = photos[type];
    return !!photo && photo.width / photo.height >= WIDE_PHOTO_RATIO;
  });
  return { ordered: lead ? [lead, ...ordered.filter((product) => product !== lead)] : ordered, hasLead: !!lead };
}

export function formatPrice(cents: number) {
  return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
}
