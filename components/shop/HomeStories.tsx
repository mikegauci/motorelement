import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { GIFTS_PATH } from "@/lib/shop/giftIdeas";
import { secondaryCtaClass } from "./homeCta";

export function CarGifts() {
  return (
    <section id="gifts" className="scroll-mt-20 bg-void pt-12 md:pt-20">
      <Container className="grid items-center gap-6 md:grid-cols-2 md:gap-12">
        <Image
          src="/images/catalog/hoodie-detail.webp"
          alt="Grey hoodie printed with a white Toyota Supra under cherry blossoms"
          width={762}
          height={504}
          sizes="(min-width: 1280px) 592px, (min-width: 768px) 50vw, 100vw"
          className="w-full"
        />
        <div className="max-w-lg">
          <SectionLabel>Personalised car gifts</SectionLabel>
          <h2 className="mt-2 text-balance font-heading text-4xl leading-none md:text-display">
            The car they still talk about
          </h2>
          <p className="mt-5 leading-relaxed text-neutral-300">
            Remember Dad’s first car? Dig out a photo and put it on a T-shirt for Father’s Day.
            For a birthday, turn a shot from your last road trip into a hoodie they can wear on the next one.
          </p>
          <p className="mt-3 leading-relaxed text-neutral-300">
            Unsure of their size? Try a ceramic mug for the workbench or a canvas print for the garage.
          </p>
          <Link href={GIFTS_PATH} className={`${secondaryCtaClass} mt-6 gap-3`}>
            Shop custom car gifts <ArrowRight size={18} aria-hidden />
          </Link>
        </div>
      </Container>
    </section>
  );
}

const cars = [
  ["supra-after.jpg", "White Toyota Supra in a Japanese garden"],
  ["mustang-after-1.jpg", "Ford Mustang against the New York skyline"],
  ["landcruiser-after.jpg", "Toyota Land Cruiser in the mountains"],
  ["mr2-after-1.jpg", "Toyota MR2 under a neon sunset"],
];

export function BrandStory() {
  return (
    <section className="bg-void pt-12 md:pt-20">
      <Container className="grid items-center gap-8 md:grid-cols-2 md:gap-12">
        <div className="max-w-lg">
          <SectionLabel>Motor Element · Est. 2018</SectionLabel>
          <h2 className="mt-2 text-balance font-heading text-4xl leading-none md:text-display">
            Every car has a story
          </h2>
          <p className="mt-5 leading-relaxed text-neutral-300">
            You can find a T-shirt with a Supra on it. Finding one with your wheels, your paint
            and the stance you spent three weekends getting right is harder. That’s why we started
            Motor Element in 2018.
          </p>
          <p className="mt-3 leading-relaxed text-neutral-300">
            JDM culture got us started. Today you can turn a European hot hatch, American muscle car
            or trail-worn 4×4 into custom artwork, all from a photo of your own car.
          </p>
          <Link href="/about" className="mt-5 inline-flex min-h-11 items-center gap-2 font-sub font-bold uppercase tracking-widest text-redline">
            Our story <ArrowRight size={18} aria-hidden />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {cars.map(([file, alt]) => (
            <Image
              key={file}
              src={`/images/gallery/builds/${file}`}
              alt={alt}
              width={800}
              height={600}
              sizes="(min-width: 1280px) 292px, (min-width: 768px) 25vw, 50vw"
            />
          ))}
        </div>
      </Container>
    </section>
  );
}
