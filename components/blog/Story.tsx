"use client";
import { Fragment } from "react";
import Image from "next/image";
import Link from "next/link";
import { trackEvent } from "@/lib/analytics/ga";
import type { GalleryBuild } from "@/lib/shop/galleryBuilds";
import {
  products,
  productUrl,
  exampleByPhoto,
  bodyBlocks,
  chosenVersion,
  placeFigures,
  type Article,
  type Figure,
  type PhotoCredit,
  type Showcase,
} from "@/lib/blog/model";

const creditLink = "underline underline-offset-4 hover:text-white";

const imageUrl = (file: string, slug?: string) =>
  slug ? `/blog/${slug}/images/${file}` : "/api/admin/blog?file=" + file;

function Credit({ credit }: { credit: PhotoCredit }) {
  return (
    <>
      Photo:{" "}
      <a
        className={creditLink}
        href={credit.sourceUrl}
        target="_blank"
        rel="noopener noreferrer"
      >
        {credit.title}
      </a>{" "}
      by {credit.author},{" "}
      {credit.licenseUrl ? (
        <a
          className={creditLink}
          href={credit.licenseUrl}
          target="_blank"
          rel="noopener noreferrer license"
        >
          {credit.license}
        </a>
      ) : (
        credit.license
      )}
      , via Wikimedia Commons
    </>
  );
}

function PhotoToPrint({ show, slug }: { show: Showcase; slug?: string }) {
  const { source, artwork, mockup, car } = show;
  return (
    <section className="mt-12">
      <h2 className="mb-4 font-heading text-3xl uppercase">
        {car.name} · From photo to print
      </h2>
      <div className="grid gap-1 sm:grid-cols-2">
        <Image
          unoptimized
          width={1536}
          height={800}
          className="aspect-square w-full bg-carbon object-cover"
          src={imageUrl(source.file, slug)}
          alt={source.alt}
        />
        <Image
          unoptimized
          width={1200}
          height={1200}
          className="aspect-square w-full object-cover"
          src={imageUrl(artwork.file, slug)}
          alt={artwork.alt}
        />
        {mockup && (
          <Image
            unoptimized
            width={1536}
            height={1024}
            className="h-auto w-full bg-carbon sm:col-span-2"
            src={imageUrl(mockup.file, slug)}
            alt={mockup.alt}
          />
        )}
      </div>
      {source.credit && (
        <p className="mt-2 text-sm text-zinc-400">
          <Credit credit={source.credit} />. Cropped here, and used to draw the
          artwork.
        </p>
      )}
    </section>
  );
}

function StoryFigure({ item, slug }: { item: Figure; slug?: string }) {
  const { file, alt, width, height, credit } = chosenVersion(item);
  return (
    <figure className="my-10">
      <Image
        unoptimized
        className="h-auto w-full bg-carbon"
        src={
          slug ? `/blog/${slug}/images/${file}` : "/api/admin/blog?file=" + file
        }
        width={width}
        height={height}
        alt={alt}
      />
      {credit && (
        <figcaption className="mt-2 text-sm text-zinc-400">
          <Credit credit={credit} />
        </figcaption>
      )}
    </figure>
  );
}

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
    !content.showcase &&
    (!content.studio || content.image) &&
    builds.find((b) => b.id === exampleByPhoto[content.photo]);
  const [name, picture] = products[content.product];
  const placed = placeFigures(content.body, content.figures);
  const figuresAt = (block: number) =>
    placed
      .get(block)
      ?.map((item) => <StoryFigure key={item.id} item={item} slug={slug} />);
  return (
    <div className="mx-auto max-w-[700px] break-words">
      {figuresAt(-1)}
      {bodyBlocks(content.body).map((text, i) => (
        <Fragment key={i}>
          {text.startsWith("## ") ? (
            <h2 className="mb-4 mt-12 font-heading text-4xl leading-tight">
              {text.slice(3)}
            </h2>
          ) : (
            <p className="mb-6 whitespace-pre-line text-lg leading-8 text-zinc-300">
              {text}
            </p>
          )}
          {figuresAt(i)}
        </Fragment>
      ))}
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
      {content.showcase && (
        <PhotoToPrint show={content.showcase} slug={slug} />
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
              alt={`${example.label} car photo used for custom artwork`}
            />
            <Image
              width={540}
              height={405}
              className="aspect-[4/3] w-full object-contain bg-carbon"
              src={example.after}
              alt={`${example.label} car illustration drawn from the photo`}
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
          alt={`${name} printed with artwork of a customer's car`}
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
