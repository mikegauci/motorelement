import { addDays, nextHoliday, type Occasion } from "@/lib/giftReminders/dates";
import type { ProductType } from "@/types/product";

export const GIFTS_PATH = "/gifts";
export const REMINDERS_PATH = "/gifts/reminders";
export const TYPICAL_DELIVERY = "1 to 2 weeks";
const ORDER_AHEAD_DAYS = 14;

interface GiftOccasion {
  slug: string;
  label: string;
  heading: string;
  copy: string;
  image: { src: string; alt: string };
  products: ProductType[];
  holiday?: Extract<Occasion, "fathers_day" | "mothers_day" | "christmas" | "valentines_day" | "st_patricks_day" | "july_4th" | "black_friday">;
  deadline?: false;
}

const PHOTOS = {
  tee: { src: "/images/catalog/tee.webp", alt: "Black T-shirt with a red NSX and Mount Fuji printed on the back" },
  teeDetail: { src: "/images/catalog/tee-detail.webp", alt: "Black T-shirt with a red NSX print, laid out next to a car key and a wheel" },
  hoodie: { src: "/images/catalog/hoodie.webp", alt: "Grey hoodie printed with a white Supra, worn in front of the same car" },
  hoodieDetail: { src: "/images/catalog/hoodie-detail.webp", alt: "Grey hoodie printed with a white Toyota Supra under cherry blossoms" },
  mug: { src: "/images/catalog/mug.webp", alt: "White mug with a Land Cruiser print on a garage workbench" },
  mugDetail: { src: "/images/catalog/mug-detail.webp", alt: "White ceramic mug with a Land Cruiser against a mountain range" },
  canvas: { src: "/images/catalog/canvas-black.webp", alt: "Black canvas print of a Mustang with the New York skyline on a desk" },
  canvasDetail: { src: "/images/catalog/canvas-black-detail.webp", alt: "Black canvas print of a grey Mustang with the New York skyline and a US flag" },
  poster: { src: "/images/catalog/poster-white.webp", alt: "White poster of a Toyota MR2 on a garage wall" },
  posterDetail: { src: "/images/catalog/poster-white-detail.webp", alt: "White satin poster of a Toyota MR2 against a neon skyline" },
};

const OCCASIONS: GiftOccasion[] = [
  {
    slug: "fathers-day",
    label: "Father's Day",
    heading: "The car Dad never got over",
    copy: "Find a photo of the one he sold, the one he's still restoring, or the one you learned to drive in. A mug suits the workbench, and a tee goes to every car meet.",
    image: PHOTOS.mug,
    products: ["mug", "t-shirt", "canvas", "hoodie", "poster"],
    holiday: "fathers_day",
  },
  {
    slug: "mothers-day",
    label: "Mother's Day",
    heading: "For the mom with the good car",
    copy: "Her first car, the family wagon or the convertible she takes out on Sundays. Put it on a mug for the morning or a canvas for the hallway.",
    image: PHOTOS.mugDetail,
    products: ["mug", "canvas", "hoodie", "t-shirt", "poster"],
    holiday: "mothers_day",
  },
  {
    slug: "christmas",
    label: "Christmas",
    heading: "Their car, under the tree",
    copy: "A hoodie for cold starts, or a canvas for the garage. December is busy for printers and couriers, so order early.",
    image: PHOTOS.hoodieDetail,
    products: ["hoodie", "mug", "canvas", "t-shirt", "poster"],
    holiday: "christmas",
  },
  {
    slug: "valentines-day",
    label: "Valentine's Day",
    heading: "They love you. And the car.",
    copy: "Use a photo from a road trip you took together. A mug is an easy pick, and a poster looks good above a desk.",
    image: PHOTOS.posterDetail,
    products: ["mug", "poster", "hoodie", "t-shirt", "canvas"],
    holiday: "valentines_day",
  },
  {
    slug: "birthday",
    label: "Birthday",
    heading: "A birthday gift nobody else will bring",
    copy: "Start with a photo of the car they talk about most. If you know their size, go for a tee or hoodie. If not, pick a mug or a print.",
    image: PHOTOS.tee,
    products: ["t-shirt", "hoodie", "mug", "canvas", "poster"],
  },
  {
    slug: "anniversary",
    label: "Anniversary",
    heading: "The car that was there from the start",
    copy: "The one from your first date, the wedding or the long drive after. Print it on canvas and hang it where you'll both see it.",
    image: PHOTOS.canvas,
    products: ["canvas", "poster", "mug", "hoodie", "t-shirt"],
  },
  {
    slug: "new-car",
    label: "New or first car",
    heading: "For the day they get the keys",
    copy: "Take a photo at the handover, or borrow one from their phone. First cars don't stay forever, but a print does.",
    image: PHOTOS.hoodie,
    products: ["poster", "t-shirt", "mug", "hoodie", "canvas"],
  },
  {
    slug: "july-4th",
    label: "4th of July",
    heading: "Muscle for the 4th of July",
    copy: "Trucks, muscle cars and anything with a V8. Put theirs on a tee for the cookout, with an American skyline behind it.",
    image: PHOTOS.canvasDetail,
    products: ["t-shirt", "canvas", "mug", "poster", "hoodie"],
    holiday: "july_4th",
  },
  {
    slug: "st-patricks-day",
    label: "St. Patrick's Day",
    heading: "For the one with the green car",
    copy: "British racing green, lime green or no green at all. A mug works for the coffee before the parade and whatever comes after.",
    image: PHOTOS.mug,
    products: ["mug", "t-shirt", "hoodie", "poster", "canvas"],
    holiday: "st_patricks_day",
  },
  {
    slug: "black-friday",
    label: "Black Friday",
    heading: "Get ahead of the holidays",
    copy: "Dig out their car photos now and have your gifts designed before December gets busy.",
    image: PHOTOS.teeDetail,
    products: ["hoodie", "t-shirt", "canvas", "mug", "poster"],
    holiday: "black_friday",
    deadline: false,
  },
];

export const GIFT_BUDGETS = [
  { slug: "under-30", label: "Under $30", fits: (cents: number) => cents < 3000 },
  { slug: "30-to-40", label: "$30 to $40", fits: (cents: number) => cents >= 3000 && cents <= 4000 },
  { slug: "over-40", label: "Over $40", fits: (cents: number) => cents > 4000 },
];

const REMINDER_SLUGS: Partial<Record<Occasion, string>> = Object.fromEntries(
  OCCASIONS.map(({ slug, holiday }) => [holiday ?? slug, slug])
);

export function giftIdeasPath(occasion: Occasion) {
  const slug = REMINDER_SLUGS[occasion];
  return slug ? `${GIFTS_PATH}?for=${slug}` : GIFTS_PATH;
}

export function orderByDay(day: string) {
  return addDays(day, -ORDER_AHEAD_DAYS);
}

export function giftOccasions(today: string) {
  return OCCASIONS.map((occasion) => ({
    ...occasion,
    date: occasion.holiday ? nextHoliday(occasion.holiday, addDays(today, 1)) : null,
  })).sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
}
