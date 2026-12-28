"use client";
import Image from "next/image";
import Link from "next/link";
import { trackEvent } from "@/lib/analytics/ga";
import type { GalleryBuild } from "@/lib/shop/galleryBuilds";
import {
  products,
  productUrl,
  exampleByPhoto,
  type Article,
} from "@/lib/blog/model";

export function Story({
  content,
  slug,
  builds,
}: {
  content: Article;
  slug?: string;
  builds: GalleryBuild[];
}) {
  const example =
    (!content.studio || content.image) &&
    builds.find((b) => b.id === exampleByPhoto[content.photo]);
  const [name, picture] = products[content.product];
  return (
    <div className="mx-auto max-w-[700px] break-words">
      {content.body.split(/\n\s*\n/).map((text, i) =>
        text.startsWith("## ") ? (
          <h2
            key={i}
            className="mb-4 mt-12 font-heading text-4xl leading-tight"
          >
            {text.slice(3)}
          </h2>
        ) : (
          <p
            key={i}
            className="mb-6 whitespace-pre-line text-lg leading-8 text-zinc-300"
          >
            {text}
          </p>
        ),
      )}
      {content.sources.length > 0 && (
        <aside className="my-10 border-l-2 border-ignition pl-5 text-sm text-zinc-300">
          <h2 className="mb-2 font-semibold text-white">Sources</h2>
          {content.sources.map((s, i) => (
            <a
              key={i}
              className="block py-1 underline underline-offset-4 hover:text-white"
              href={s.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {s.title} ↗
            </a>
          ))}
        </aside>
      )}
      {example && (
        <section className="mt-12">
          <h2 className="mb-4 font-heading text-3xl uppercase">
            {example.label} · From photo to print
          </h2>
          <div className="grid gap-1 sm:grid-cols-2">
            <Image
              width={540}
              height={405}
              className="aspect-[4/3] w-full object-contain bg-carbon"
              src={example.before}
              alt={example.label + " original photo"}
            />
            <Image
              width={540}
              height={405}
              className="aspect-[4/3] w-full object-contain bg-carbon"
              src={example.after}
              alt={example.label + " finished illustration"}
            />
          </div>
        </section>
      )}
      <Link
        href={productUrl(content.product)}
        onClick={() =>
          slug &&
          trackEvent("blog_product_click", {
            article_slug: slug,
            product_slug: content.product,
          })
        }
        className="group mt-12 grid items-center gap-6 border border-border bg-carbon p-5 transition hover:border-ignition sm:grid-cols-[40%_1fr]"
      >
        <Image
          className="aspect-square w-full object-cover"
          width={360}
          height={360}
          src={"/images/catalog/" + picture + ".webp"}
          alt={name}
        />
        <div>
          <h2 className="font-heading text-3xl uppercase">{name}</h2>
          <p className="my-3 leading-relaxed text-zinc-300">{content.pitch}</p>
          <span className="font-sub text-lg font-bold uppercase tracking-wider text-white group-hover:underline">
            Design yours →
          </span>
        </div>
      </Link>
    </div>
  );
}
