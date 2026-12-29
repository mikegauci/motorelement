import { STATIC_GALLERY_BUILDS } from "@/lib/shop/galleryBuilds";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container } from "@/components/ui/Container";
import { Story } from "@/components/blog/Story";
import { Details, Stories } from "@/components/blog/Stories";
import { pageMetadata } from "@/lib/seo/metadata";
import {
  serializeJsonLd,
  breadcrumbJsonLd,
  SITE_NAME,
} from "@/lib/seo/structuredData";
import { siteUrl } from "@/lib/email/layout";
import { published } from "@/lib/blog/queries";
import { coverUrl, modified, publicFiles } from "@/lib/blog/model";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };
async function current({ params }: Props) {
  const [post] = await published((await params).slug);
  if (!post) notFound();
  return post;
}
export async function generateMetadata(props: Props) {
  const post = await current(props);
  return pageMetadata({
    path: "/blog/" + post.slug,
    title: post.content.title + " | Motor Element",
    description: post.content.description,
    type: "article",
    image: {
      url: coverUrl(post),
      width: 1200,
      height: 630,
      alt: post.content.alt,
    },
  });
}
export default async function ArticlePage(props: Props) {
  const post = await current(props);
  const content = post.content;
  const related = (await published())
    .filter((p) => p.slug !== post.slug)
    .sort(
      (a, b) =>
        Number(b.content.category === content.category) -
        Number(a.content.category === content.category),
    )
    .slice(0, 3);
  const publisher = {
    "@type": "Organization",
    name: SITE_NAME,
    url: siteUrl(),
  };
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      breadcrumbJsonLd([
        { name: "Home", path: "/" },
        { name: "Blog", path: "/blog" },
        { name: content.title, path: "/blog/" + post.slug },
      ]),
      {
        "@type": "BlogPosting",
        headline: content.title,
        description: content.description,
        articleSection: content.category,
        image: [
          siteUrl() + coverUrl(post),
          ...new Set(
            publicFiles(content).map(
              (file) => `${siteUrl()}/blog/${post.slug}/images/${file}`,
            ),
          ),
        ],
        mainEntityOfPage: siteUrl() + "/blog/" + post.slug,
        datePublished: post.publish_at,
        dateModified: modified(post).toISOString(),
        author: publisher,
        publisher,
        citation: content.sources.map((s) => s.url),
      },
    ],
  };
  return (
    <Container className="pb-24 pt-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(graph) }}
      />
      <article>
        <header className="mx-auto max-w-4xl break-words">
          <Link href="/blog" className="mb-8 inline-block hover:underline">
            ← All stories
          </Link>
          <Details post={post} />
          <h1 className="my-5 font-heading text-[clamp(2.5rem,6vw,5rem)] uppercase leading-none">
            {content.title}
          </h1>
          <p className="max-w-3xl text-xl leading-relaxed text-zinc-300">
            {content.description}
          </p>
          <p className="mt-5 text-sm text-zinc-400">
            By Motor Element ·{" "}
            {Math.ceil(content.body.split(/\s+/).length / 220)} min read
          </p>
        </header>
        <Image
          unoptimized
          preload
          className="mx-auto my-10 w-full max-w-5xl"
          src={coverUrl(post)}
          width={1200}
          height={630}
          alt={content.alt}
        />
        <Story
          builds={STATIC_GALLERY_BUILDS}
          content={content}
          slug={post.slug}
        />
      </article>
      {related.length > 0 && (
        <>
          <h2 className="mb-7 mt-20 font-heading text-4xl uppercase">
            Keep reading
          </h2>
          <Stories posts={related} />
        </>
      )}
    </Container>
  );
}
