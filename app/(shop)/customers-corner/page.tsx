import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { PRIMARY_BUILD_HREF, PRIMARY_BUILD_LABEL, primaryCtaClass } from "@/components/shop/homeCta";
import { getPublicCornerBuilds } from "@/lib/supabase/queries/customersCorner";
import { STATIC_GALLERY_BUILDS } from "@/lib/shop/galleryBuilds";
import { siteUrl } from "@/lib/email/layout";

const TITLE = "Customer's Corner: Real Customer Car Builds | Motor Element";
const DESCRIPTION =
  "Real cars, real owners. See custom car tees our customers designed from a photo of their own ride, and find out how to get your build featured.";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: `${siteUrl()}/customers-corner` },
  openGraph: { title: TITLE, description: DESCRIPTION, url: `${siteUrl()}/customers-corner` },
};

const STEPS = [
  {
    title: "Tick the box when you order",
    body: "On the product page, tick “Feature my build in Customer's Corner”. It changes nothing about your order or price.",
  },
  {
    title: "We pick standout builds",
    body: "We look through opted-in orders once they're paid and choose a few favourite designs.",
  },
  {
    title: "Your build goes up here",
    body: "Your car photo and finished tee are shown with your first name only. Never your surname, email or address.",
  },
];

interface CornerCard {
  id: string;
  label: string;
  credit: string | null;
  before: string;
  after: string;
}

function BuildCard({ build }: { build: CornerCard }) {
  return (
    <li className="overflow-hidden border border-border bg-carbon">
      <div className="grid grid-cols-2">
        {[
          { src: build.before, tag: "The car" },
          { src: build.after, tag: "The tee" },
        ].map((image) => (
          <div key={image.tag} className="relative aspect-[4/5]">
            <Image
              src={image.src}
              alt={`${build.label} ${image.tag.toLowerCase()}`}
              fill
              sizes="(min-width: 1024px) 200px, (min-width: 640px) 25vw, 50vw"
              className="object-cover"
            />
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-void/70 to-transparent px-3 pb-1 pt-8 font-sub text-[10px] font-bold uppercase tracking-widest text-white/80">
              {image.tag}
            </span>
          </div>
        ))}
      </div>
      <div className="flex items-baseline justify-between gap-3 px-4 py-3">
        <p className="font-heading text-2xl uppercase leading-none text-white">{build.label}</p>
        {build.credit && (
          <p className="font-sub text-xs font-bold uppercase tracking-widest text-muted">
            {build.credit}&apos;s build
          </p>
        )}
      </div>
    </li>
  );
}

export default async function CustomersCornerPage() {
  const builds = await getPublicCornerBuilds();
  const cards: CornerCard[] =
    builds.length > 0
      ? builds.map((build) => ({
          id: build.id,
          label: build.carLabel,
          credit: build.firstName,
          before: build.photoUrl,
          after: build.mockupUrl,
        }))
      : STATIC_GALLERY_BUILDS.map((build) => ({ ...build, credit: null }));

  return (
    <div className="bg-void py-16 md:py-24">
      <Container>
        <div className="max-w-2xl">
          <SectionLabel>COMMUNITY</SectionLabel>
          <h1 className="mt-2 font-heading text-[44px] leading-none text-white md:text-display">
            CUSTOMER&apos;S CORNER
          </h1>
          <p className="mt-4 text-[15px] text-muted md:text-base">
            Real cars from real owners, turned into tees. Tick the box when you order and your
            build could be featured here.
          </p>
        </div>

        <section aria-labelledby="how-to-be-featured" className="mt-10 border border-border bg-obsidian p-6 md:p-8">
          <h2 id="how-to-be-featured" className="font-mono text-xs uppercase tracking-widest text-ignition">
            How to get featured
          </h2>
          <ol className="mt-6 grid gap-6 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center bg-ignition font-sub text-sm font-bold text-white">
                  {index + 1}
                </span>
                <span>
                  <span className="block font-sub text-sm font-bold uppercase tracking-widest text-white">
                    {step.title}
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed text-muted">{step.body}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-xs text-muted">
            It&apos;s optional. Changed your mind?{" "}
            <Link href="/contact" className="text-white underline underline-offset-4 hover:text-ignition">
              Let us know
            </Link>{" "}
            and we&apos;ll take it down.
          </p>
        </section>

        <section aria-labelledby="builds-heading" className="mt-14">
          <h2 id="builds-heading" className="font-heading text-[32px] leading-none text-white md:text-5xl">
            {builds.length > 0 ? "FEATURED BUILDS" : "EXAMPLE BUILDS"}
          </h2>
          {builds.length === 0 && (
            <p className="mt-2 text-sm text-muted">
              The first customer builds are on their way. Here&apos;s the kind of thing we make.
            </p>
          )}
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((card) => (
              <BuildCard key={card.id} build={card} />
            ))}
          </ul>
        </section>

        <div className="mt-16 flex flex-col items-center gap-4 border border-border bg-obsidian p-6 text-center md:p-8">
          <p className="font-heading text-3xl text-white">YOUR CAR COULD BE NEXT</p>
          <Link href={PRIMARY_BUILD_HREF} className={primaryCtaClass}>
            {PRIMARY_BUILD_LABEL}
          </Link>
        </div>
      </Container>
    </div>
  );
}
