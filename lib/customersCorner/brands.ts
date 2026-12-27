import { CAR_MAKES } from "@/lib/shop/recommendations";

export const OTHER_BRAND = "other";

const NAMES: Record<string, string> = {
  bmw: "BMW",
  gmc: "GMC",
  tvr: "TVR",
  mini: "MINI",
  mclaren: "McLaren",
  seat: "SEAT",
  mercedes: "Mercedes-Benz",
  "rolls-royce": "Rolls-Royce",
  citroen: "Citroën",
  [OTHER_BRAND]: "Other makes",
};

export function brandName(brand: string): string {
  return (
    NAMES[brand] ??
    brand
      .split("-")
      .map((word) => word[0].toUpperCase() + word.slice(1))
      .join(" ")
  );
}

export const CORNER_BRANDS = [
  ...CAR_MAKES.map((value) => ({ value, label: brandName(value) })).sort((a, b) => a.label.localeCompare(b.label)),
  { value: OTHER_BRAND, label: brandName(OTHER_BRAND) },
];

export function isCornerBrand(value: string) {
  return CORNER_BRANDS.some((brand) => brand.value === value);
}

export function carName({ brand, model, year }: { brand: string; model: string; year: number | null }) {
  return [year, brand === OTHER_BRAND ? null : brandName(brand), model].filter(Boolean).join(" ");
}
