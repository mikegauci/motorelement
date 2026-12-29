import { renderTime } from "@/lib/renderTime";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { FaqAccordion } from "@/components/shop/FaqAccordion";
import { GiftCardTile } from "@/components/shop/giftCards/GiftCardPromos";
import { ReminderForm } from "@/components/shop/gifts/ReminderForm";
import { ProductCard } from "@/components/shop/product/ProductCard";
import { CarLinks } from "@/components/cars/CarLinks";
import { promotedCars } from "@/lib/cars/promoted";
import { giftCardsPromoted } from "@/lib/giftCards/sales";
import { formatReminderDay, utcDay } from "@/lib/giftReminders/dates";
import { reminderAccess } from "@/lib/giftReminders/settings";
import { pageMetadata } from "@/lib/seo/metadata";
import { GIFT_BUDGETS, GIFTS_PATH, giftOccasions, orderByDay, TYPICAL_DELIVERY } from "@/lib/shop/giftIdeas";
import { getDropProductIds } from "@/lib/supabase/queries/drops";
import { getActiveProducts } from "@/lib/supabase/queries/products";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Custom Car Gifts by Occasion & Budget | Motor Element",
  description:
    "Personalised gifts for car people, made from a photo of their car. Pick by occasion or budget: Father's Day, birthdays, Christmas and more.",
  path: GIFTS_PATH,
  image: {
    url: "/images/catalog/hoodie-detail.webp",
    width: 762,
    height: 504,
    alt: "Grey hoodie printed with a white Toyota Supra under cherry blossoms",
  },
});

const questions = [
  {
    question: "What photo do I need?",
    answer:
      "Any sharp, well-lit photo with the whole car in frame. One from their phone or an old print you've scanned works too. You'll see a preview before you order.",
  },
  {
    question: "What if I don't know their size?",
    answer: "Pick a mug, poster or canvas print, or send a gift card and let them choose.",
  },
  {
    question: "Will it arrive in time?",
    answer: `Each gift is made to order and usually arrives in ${TYPICAL_DELIVERY}. Order earlier around the holidays, when couriers are busy.`,
  },
];

const chipClass =
  "flex min-h-11 shrink-0 items-center whitespace-nowrap border px-4 font-sub text-base font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

function Chip({ href, active, children }: { href: string; active: boolean; children: string }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "true" : undefined}
      className={`${chipClass} ${active ? "border-ignition bg-ignition/15 text-white" : "border-border bg-carbon text-white/80 hover:border-white/40 hover:text-white"}`}
    >
      {children}
    </Link>
  );
}

function giftsHref(occasion: string, budget?: string) {
  return `${GIFTS_PATH}?${new URLSearchParams({ for: occasion, ...(budget && { budget }) })}`;
}

export default async function GiftsPage({
  searchParams,
}: {
  searchParams: Promise<{ for?: string | string[]; budget?: string | string[] }>;
}) {
  const [params, { data: allProducts }, { data: dropIds }, giftCards, reminders, cars] = await Promise.all([
    searchParams,
    getActiveProducts(),
    getDropProductIds(),
    giftCardsPromoted(),
    reminderAccess(),
    promotedCars(),
  ]);
  const today = utcDay(renderTime());
  const occasions = giftOccasions(today);
  const occasion = occasions.find(({ slug }) => slug === params.for) ?? occasions[0];
  const budget = GIFT_BUDGETS.find(({ slug }) => slug === params.budget);
  const rank = (type: (typeof occasion.products)[number]) => {
    const index = occasion.products.indexOf(type);
    return index === -1 ? occasion.products.length : index;
  };
  const products = (allProducts ?? [])
    .filter((product) => !dropIds?.has(product.id) && (!budget || budget.fits(product.basePrice)))
    .sort((a, b) => rank(a.type) - rank(b.type));
  const orderBy = occasion.date && occasion.deadline !== false ? orderByDay(occasion.date) : null;

  return (
    <div className="bg-void pb-20 pt-10 md:pb-28 lg:pt-14">
      <Container>
        <h1 className="max-w-4xl text-balance font-heading text-[2.75rem] leading-none text-white sm:text-5xl lg:text-7xl">
          Gifts for people who love their car
        </h1>
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-neutral-300">
          Send us a photo of their car and we&apos;ll turn it into art on something they&apos;ll use. Pick an occasion or a
          budget to start.
        </p>

        <nav aria-label="Occasions" className="-mx-6 mt-8 flex gap-3 overflow-x-auto px-6 py-1 lg:mx-0 lg:flex-wrap lg:px-0">
          {occasions.map(({ slug, label }) => (
            <Chip key={slug} href={giftsHref(slug, budget?.slug)} active={slug === occasion.slug}>
              {label}
            </Chip>
          ))}
        </nav>

        <section className="mt-8 grid items-center gap-6 md:grid-cols-2 md:gap-12">
          <div className="relative aspect-[3/2] overflow-hidden bg-carbon">
            <Image
              src={occasion.image.src}
              alt={occasion.image.alt}
              fill
              priority
              sizes="(min-width: 1280px) 592px, (min-width: 768px) 50vw, 100vw"
              className="object-cover"
            />
          </div>
          <div className="max-w-lg">
            <h2 className="text-balance font-heading text-4xl leading-none text-white md:text-display">{occasion.heading}</h2>
            <p className="mt-5 leading-relaxed text-neutral-300">{occasion.copy}</p>
            {occasion.date && (
              <p className="mt-5 border-l-2 border-ignition pl-4 leading-relaxed text-white">
                {occasion.label} is {formatReminderDay(occasion.date)}.{" "}
                {orderBy &&
                  (orderBy >= today
                    ? `Order by ${formatReminderDay(orderBy, "short")} to allow time for printing and delivery.`
                    : `Printed gifts usually take ${TYPICAL_DELIVERY}, so one ordered now might be late.${giftCards ? " A gift card arrives by email." : ""}`)}
              </p>
            )}
          </div>
        </section>

        <section aria-labelledby="gift-ideas" className="mt-14 md:mt-20">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <h2 id="gift-ideas" className="font-heading text-4xl text-white sm:text-5xl">
              {budget ? `Gifts ${budget.label.toLowerCase()}` : "Pick a gift"}
            </h2>
            <nav aria-label="Budgets" className="-mx-6 flex gap-3 overflow-x-auto px-6 py-1 md:mx-0 md:px-0">
              <Chip href={giftsHref(occasion.slug)} active={!budget}>
                Any budget
              </Chip>
              {GIFT_BUDGETS.map(({ slug, label }) => (
                <Chip key={slug} href={giftsHref(occasion.slug, slug)} active={slug === budget?.slug}>
                  {label}
                </Chip>
              ))}
            </nav>
          </div>
          <div className="mt-8 grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                headingLevel="h3"
                sizes="(min-width: 1280px) 395px, (min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
              />
            ))}
            {giftCards && <GiftCardTile />}
          </div>
          {products.length === 0 && (
            <p className="mt-8 text-neutral-300">
              Nothing at this price right now.{" "}
              <Link href={giftsHref(occasion.slug)} className="text-white underline underline-offset-4">
                See every gift
              </Link>
              .
            </p>
          )}
          <p className="mt-8 text-sm text-white/60">Prices are in US dollars, before shipping.</p>
        </section>

        <CarLinks
          cars={cars}
          title="Know what they drive?"
          text="Pick their car to see finished artwork, and which photo to look for."
          className="mt-16 border-t border-border pt-12 md:mt-24"
        />

        {reminders !== "closed" && (
          <section id="reminders" className="mt-16 scroll-mt-28 border-t border-border pt-12 md:mt-24">
            {reminders === "staff" && (
              <p role="status" className="mb-8 border border-yellow-500/40 bg-yellow-900/20 px-4 py-3 text-sm text-yellow-200">
                Gift reminders are closed to customers here. Only signed-in staff can see this form.
              </p>
            )}
            <div className="grid gap-8 lg:grid-cols-3 lg:gap-12">
              <div>
                <h2 className="font-heading text-4xl text-white sm:text-5xl">Never miss a date</h2>
                <p className="mt-4 leading-relaxed text-neutral-300">
                  Tell us the dates that matter. We&apos;ll email you in time to get something made. No account needed.
                </p>
              </div>
              <div className="min-w-0 lg:col-span-2">
                <ReminderForm />
              </div>
            </div>
          </section>
        )}

        <section className="mt-16 grid gap-8 border-t border-border pt-12 md:mt-24 lg:grid-cols-3 lg:gap-12">
          <h2 className="font-heading text-4xl text-white sm:text-5xl">Before you order</h2>
          <div className="lg:col-span-2">
            <FaqAccordion items={questions} name="gifts-faq" />
          </div>
        </section>
      </Container>
    </div>
  );
}
