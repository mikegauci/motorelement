export type GenerationKind =
  | "car"
  | "car_tweak"
  | "background_text"
  | "background_image"
  | "background_tweak"
  | "car_tags"
  | "blog_text"
  | "blog_plan"
  | "blog_image"
  | "blog_mockup";

export const GENERATION_KIND_LABELS: Record<GenerationKind, string> = {
  car: "Car illustration",
  car_tweak: "Car tweak",
  background_text: "Background (text)",
  background_image: "Background (photo)",
  background_tweak: "Background tweak",
  car_tags: "Car tagging",
  blog_text: "Blog research and writing",
  blog_plan: "Blog image planning",
  blog_image: "Blog images",
  blog_mockup: "Blog product mockups",
};
