import type { ProductType } from "@/types/product";

interface ProductRating {
  value: number;
  count: number;
  source: string;
}

export const PRODUCT_RATING: ProductRating | null = null;

export const PRODUCTION_DAYS = "2–5 business days";
export const SHIPPING_DAYS = "5–10 business days";

export const PRODUCT_PROMISE = "Your car. Illustrated. Printed.";

interface SizeGuide {
  columns: string[];
  rows: { size: string; values: number[] }[];
  note: string;
}

interface ProductCopy {
  benefits: string[];
  details: string[];
  care: string[];
  sizeGuide: SizeGuide | null;
  sizingNote: string;
}

const TEE_SIZE_GUIDE: SizeGuide = {
  columns: ["Chest width", "Body length"],
  rows: [
    { size: "S", values: [18, 28] },
    { size: "M", values: [20, 29.25] },
    { size: "L", values: [22, 30.25] },
    { size: "XL", values: [24, 31.25] },
    { size: "2XL", values: [26, 32.5] },
    { size: "3XL", values: [28, 33.5] },
    { size: "4XL", values: [30, 34.5] },
    { size: "5XL", values: [32, 35.5] },
  ],
  note: "Measured flat across the chest, 1 inch below the armpit, and from the high point of the shoulder to the hem. Allow ±1 inch.",
};

const GENERIC_COPY: ProductCopy = {
  benefits: [
    "A one-off illustration of your own car, included in the price",
    "Printed to order with your exact layout",
    "Free reprint if anything's wrong",
  ],
  details: ["Printed on demand by our production partner"],
  care: ["Follow the care label on the product"],
  sizeGuide: null,
  sizingNote: "Need help choosing a size? Contact us before you order.",
};

const PRODUCT_COPY: Partial<Record<ProductType, ProductCopy>> = {
  "t-shirt": {
    benefits: [
      "A one-off illustration of your own car, included in the price",
      "Soft, midweight cotton with a modern unisex fit",
      "Front or back print, with optional background, text and corner logo",
    ],
    details: [
      "Gildan Softstyle 64000, 4.5 oz/yd² (153 g/m²)",
      "Solid colours are 100% ring-spun cotton; Sport Grey is 90% cotton, 10% polyester",
      "Unisex fit, seamless tubular body with twill-taped shoulders",
      "Ribbed collar that holds its shape",
      "Direct-to-garment print, made to order",
    ],
    care: [
      "Machine wash cold, inside out, with similar colours",
      "Tumble dry low or hang to dry",
      "Do not iron directly on the print",
      "Do not bleach or dry clean",
    ],
    sizeGuide: TEE_SIZE_GUIDE,
    sizingNote: "Unisex fit that runs true to size. Size up for a looser fit.",
  },
  hoodie: {
    benefits: [
      "A one-off illustration of your own car, included in the price",
      "Heavyweight fleece for cold mornings at the meet",
      "Front or back print, with optional background, text and corner logo",
    ],
    details: [
      "Heavyweight fleece",
      "Unisex fit with a hood and front pocket",
      "Direct-to-garment print, made to order",
    ],
    care: [
      "Machine wash cold, inside out, with similar colours",
      "Tumble dry low or hang to dry",
      "Do not iron directly on the print",
      "Do not bleach or dry clean",
    ],
    sizeGuide: null,
    sizingNote: "Unisex fit that runs true to size. Size up for a relaxed fit.",
  },
  mug: {
    benefits: [
      "A one-off illustration of your own car, included in the price",
      "Glossy ceramic with a vivid, durable print",
      "Made to order in white or black",
    ],
    details: [
      "Glossy ceramic mug",
            "Printed to order",
    ],
    care: [
      "Dishwasher and microwave safe",
      "Hand washing keeps the print bright for longer",
    ],
    sizeGuide: null,
    sizingNote: "Choose the capacity that suits your coffee habit.",
  },
};

export function productCopy(type: ProductType): ProductCopy {
  return PRODUCT_COPY[type] ?? GENERIC_COPY;
}

export function productMetaDescription(name: string): string {
  return `${name} printed with a custom illustration of your own car. Upload a photo, get your illustration in about a minute, choose a background and text, and we print and ship it to you.`;
}
