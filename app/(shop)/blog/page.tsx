import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { Details, Stories } from "@/components/blog/Stories";
import { published } from "@/lib/blog/queries";
import { coverUrl } from "@/lib/blog/model";
import { pageMetadata } from "@/lib/seo/metadata";
export const dynamic = "force-dynamic";
const metadata = pageMetadata({
  path: "/blog",
  title: "Car Culture, Motorsport & Car Art Guides | Motor Element Blog",
  description:
    "Read stories behind iconic cars, learn to photograph your build and find personal gifts for car enthusiasts.",
});

export async function generateMetadata() {
  const posts = await published();
  return posts.length ? metadata : { ...metadata, robots: { index: false, follow: true } };
}

export default async function Blog({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; page?: string }>;
}) {
  const all = await published();
  const filters = Array.from(new Set(all.map((p) => p.content.category)));
  const query = await searchParams;
  const category = filters.find((c) => c === query.category);
  const posts = all.filter((p) => !category || p.content.category === category);
  const pages = Math.ceil(posts.length / 10);
  const page = Math.max(
    1,
    Math.min(pages, Number.parseInt(query.page || "1", 10) || 1),
  );
  const [lead, ...rest] = posts.slice((page - 1) * 10, page * 10);
  const href = (n: number) =>
    "/blog?page=" +
    n +
    (category ? "&category=" + encodeURIComponent(category) : "");
  return (
    <Container className="pb-24 pt-10">
      <div className="mb-10 flex flex-wrap items-center justify-between gap-5 border-b border-border pb-6">
        <h1 className="font-heading text-[clamp(2rem,10vw,3rem)] uppercase">
          Motor Element Blog
        </h1>
        <nav
          aria-label="Blog categories"
          className="flex flex-wrap gap-x-5 font-sub text-lg font-bold uppercase"
        >
          {[undefined, ...filters].map((c) => (
            <Link
              key={c || "all"}
              href={c ? "/blog?category=" + encodeURIComponent(c) : "/blog"}
              aria-current={c === category ? "page" : undefined}
              className="inline-flex min-h-11 items-center text-zinc-400 hover:text-white aria-[current=page]:text-white aria-[current=page]:underline decoration-ignition decoration-2 underline-offset-8"
            >
              {c || "All stories"}
            </Link>
          ))}
        </nav>
      </div>
      {lead ? (
        <Link href={"/blog/" + lead.slug} className="group block break-words">
          <Details post={lead} />
          <div className="mb-8 mt-3 grid items-end gap-5 lg:grid-cols-[1.8fr_1fr] lg:gap-16">
            <h2 className="font-heading text-[clamp(2.25rem,5vw,4.75rem)] uppercase leading-[.98]">
              {lead.content.title}
            </h2>
            <div>
              <p className="mb-4 leading-relaxed text-zinc-300">
                {lead.content.description}
              </p>
              <span className="inline-flex min-h-11 items-center bg-ignition px-5 font-sub text-base font-bold uppercase tracking-widest transition group-hover:bg-red-700">
                Read story →
              </span>
            </div>
          </div>
          <div className="overflow-hidden">
            <Image
              unoptimized
              preload
              src={coverUrl(lead)}
              width={1200}
              height={630}
              alt={lead.content.alt}
              className="w-full transition duration-700 motion-safe:group-hover:scale-[1.02]"
            />
          </div>
        </Link>
      ) : (
        <p>Our first stories are coming soon.</p>
      )}
      {rest.length > 0 && (
        <>
          <h2 className="mb-7 mt-16 font-heading text-4xl uppercase">
            More stories
          </h2>
          <Stories posts={rest} />
        </>
      )}
      {pages > 1 && (
        <nav aria-label="Blog pages" className="mt-12 flex gap-6">
          {page > 1 && <Link href={href(page - 1)}>← Newer</Link>}
          {page} / {pages}
          {page < pages && <Link href={href(page + 1)}>Older →</Link>}
        </nav>
      )}
    </Container>
  );
}
