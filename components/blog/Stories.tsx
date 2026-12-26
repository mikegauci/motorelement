import Image from "next/image";
import Link from "next/link";
import { coverUrl, type Post } from "@/lib/blog/model";
export function Details({ post }: { post: Post }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 font-sub text-base font-bold uppercase tracking-widest">
      <span className="text-red-400">{post.content.category}</span>
      <time className="text-zinc-400" dateTime={post.publish_at!}>
        {new Date(post.publish_at!).toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        })}
      </time>
    </div>
  );
}
export function Stories({ posts }: { posts: Post[] }) {
  return (
    <div className="grid gap-x-7 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
      {posts.map((p) => (
        <Link
          className="group min-w-0 transition motion-safe:hover:-translate-y-0.5"
          key={p.slug}
          href={"/blog/" + p.slug}
        >
          <div className="mb-4 overflow-hidden">
            <Image
              unoptimized
              width={1200}
              height={630}
              className="w-full transition duration-500 motion-safe:group-hover:scale-[1.03]"
              src={coverUrl(p)}
              alt={p.content.alt}
            />
          </div>
          <Details post={p} />
          <h3 className="mt-2 break-words font-heading text-3xl leading-tight group-hover:underline">
            {p.content.title}
          </h3>
        </Link>
      ))}
    </div>
  );
}
