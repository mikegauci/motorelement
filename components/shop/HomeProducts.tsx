import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { examples } from "@/lib/shop/catalogExamples";
import type { Product } from "@/types/product";

export function HomeProducts({ products }: { products: Product[] }) {
  const featured = products.filter(({ slug }) => Object.hasOwn(examples, slug));
  if (!featured.length) return null;

  return (
    <section aria-label="Shop by product" className="bg-obsidian py-7 md:py-10">
      <Container>
        <div className="mb-5 flex items-center justify-between gap-2">
          <h2 className="font-heading text-2xl md:text-4xl">Pick your product</h2>
          <Link href="/products" className="flex items-center gap-2 font-sub text-sm font-bold uppercase tracking-widest text-redline">
            Shop all <ArrowRight size={16} />
          </Link>
        </div>
        <div className="-mx-6 flex snap-x snap-mandatory scroll-px-6 gap-3 overflow-x-auto px-6 pb-2 md:gap-5">
          {featured.map(({ id, name, slug, basePrice, thumbnailUrl }) => (
            <Link key={id} href={`/product/${slug}`} className="group flex flex-col w-[42%] min-w-[144px] md:min-w-0 shrink-0 snap-start sm:w-[29%] md:w-auto md:flex-1">
              <div className="relative aspect-square overflow-hidden">
                <Image
                  src={thumbnailUrl ?? `/images/catalog/${examples[slug].image}.webp`}
                  alt=""
                  fill
                  className="object-cover motion-safe:transition-transform motion-safe:group-hover:scale-[1.03]"
                  sizes="(min-width: 1280px) 230px, (min-width: 768px) 20vw, 42vw"
                />
              </div>
              <div className="mt-2 flex flex-1 flex-col gap-1">
                <h3 className="font-heading text-lg leading-tight text-balance">{name}</h3>
                <span className="mt-auto font-mono text-xs text-neutral-300">${(basePrice / 100).toFixed(2)}</span>
              </div>
            </Link>
          ))}
        </div>
      </Container>
    </section>
  );
}
