import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Product } from "@/types/product";
import { examples } from "@/lib/shop/catalogExamples";

interface ProductCardProps {
  product: Product;
  priority?: boolean;
  sizes: string;
  id?: string;
  className?: string;
  headingLevel?: "h2" | "h3";
}

export function ProductCard({
  product,
  priority = false,
  sizes,
  id,
  className = "",
  headingLevel: Heading = "h2",
}: ProductCardProps) {
  const example = examples[product.slug];
  const src = product.thumbnailUrl ?? (example ? `/images/catalog/${example.image}.webp` : null);
  return (
    <Link
      id={id}
      href={`/product/${product.slug}`}
      className={`group flex flex-col focus-visible:outline-offset-4 ${className}`.trim()}
    >
      <div className="relative aspect-square overflow-hidden bg-carbon">
        {src && (
          <Image
            src={src}
            alt={product.thumbnailUrl ? product.name : example?.alt ?? product.name}
            fill
            priority={priority}
            sizes={sizes}
            className="object-cover duration-300 motion-safe:transition-transform motion-safe:group-hover:scale-[1.025]"
          />
        )}
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-3">
        <Heading className="font-heading text-2xl lg:text-3xl">{product.name}</Heading>
        <span className="font-mono text-sm">${(product.basePrice / 100).toFixed(2)}</span>
      </div>
      <p className="mb-4 mt-2 max-w-lg text-sm leading-relaxed text-neutral-300">
        {example?.copy ?? product.description}
      </p>
      <span className="mt-auto flex items-center gap-2 font-sub text-sm font-bold uppercase tracking-widest text-redline">
        Design yours <ArrowRight size={16} className="motion-safe:transition-transform group-hover:translate-x-1" />
      </span>
    </Link>
  );
}
