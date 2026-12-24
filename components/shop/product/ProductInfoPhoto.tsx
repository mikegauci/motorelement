import Image from "next/image";
import type { ProductType } from "@/types/product";

type Shot = "details" | "material" | "sizing" | "care" | "shipping";

const descriptions: Record<ProductType, Record<Shot, string>> = {
  canvas: {
    details: "Upright American Muscle canvas showing the matte print and wrapped black edge",
    material: "Pine stretcher and rubber wall bumper on the back of the canvas",
    sizing: "Three canvas sizes displayed above a garage workbench for comparison",
    care: "Dusting the canvas with a soft, dry cloth",
    shipping: "Example of a canvas being packed in a cardboard box",
  },
  "t-shirt": {
    details: "Red sports car printed on black cotton jersey",
    material: "Ribbed crew neck and stitching on the black T-shirt",
    sizing: "Back view showing how the T-shirt fits across the shoulders and waist",
    care: "An inside-out T-shirt hanging to dry",
    shipping: "Folded printed T-shirt ready for mailing",
  },
  hoodie: {
    details: "Supra print above the hoodie's front pocket",
    material: "Ribbed cuff and brushed fleece inside the hoodie",
    sizing: "Front view showing the relaxed fit and hem of the hoodie",
    care: "A grey hoodie being loaded into a washing machine",
    shipping: "Folded printed hoodie on the packing bench",
  },
  mug: {
    details: "Mountain and off-road illustration on glossy ceramic",
    material: "Curved handle and rim of a black ceramic mug",
    sizing: "Smaller white and larger black mugs side by side",
    care: "Hand washing the printed mug with a soft sponge",
    shipping: "Printed mug with protective packing paper in a box",
  },
  poster: {
    details: "Retro car illustration printed on white satin paper",
    material: "Curved edge showing the thin satin paper",
    sizing: "Landscape poster above a garage tool cabinet",
    care: "Handling a poster by its edges",
    shipping: "Rolled poster beside a cardboard mailing tube",
  },
};

export default function ProductInfoPhoto({ type, shot }: { type: ProductType; shot: Shot }) {
  const paired = shot === "details" || shot === "material";
  const file = type === "canvas" && shot === "material" ? "back"
    : type === "t-shirt" && shot === "details" ? "details-nsx991"
    : shot;
  return (
    <Image
      src={`/images/product-info/${type}/${file}.webp`}
      alt={descriptions[type][shot]}
      width={paired ? 640 : 1200}
      height={file === "back" ? 640 : paired ? 800 : 675}
      sizes={paired ? "(min-width: 1024px) 300px, 50vw" : "(min-width: 1024px) 600px, 100vw"}
      className={paired ? "mb-4 aspect-[4/5] h-auto w-full object-cover" : "mb-4 h-auto w-full"}
    />
  );
}
