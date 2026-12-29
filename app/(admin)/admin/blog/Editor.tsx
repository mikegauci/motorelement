"use client";
import { useEffect, useState } from "react";
import type { GalleryBuild } from "@/lib/shop/galleryBuilds";
import Image from "next/image";
import { Story } from "@/components/blog/Story";
import { Figures } from "./Figures";
import { Jobs } from "./Jobs";
import { Showcase } from "./Showcase";
import { formatUsd } from "@/lib/admin/usd";
import { GENERATION_KIND_LABELS } from "@/lib/generation/labels";
import type { BlogJob } from "@/lib/blog/progress";
import type { PostCosts } from "@/lib/supabase/queries/aiCosts";
import {
  addCovers,
  article,
  workingDraft,
  categories,
  photos,
  products,
  status,
  type Article,
  type Post,
} from "@/lib/blog/model";

const empty: Article = {
  title: "",
  body: "",
  description: "",
  category: "Car culture",
  photo: "nsx",
  studio: null,
  alt: photos.nsx[1],
  product: "classic-tee",
  pitch: "",
  sources: [],
};
const topics = [
  "What makes the Mustang chase in Bullitt work? Explore the camera angles.",
  "How Initial D turned the AE86 into a Japanese car culture icon",
  "Valentine’s gifts made from a road trip photo",
  "What is a NASCAR throwback paint scheme? Use Darlington examples.",
  "What do rally co-drivers say? Explain pace notes with examples.",
  "Why did Lewis Hamilton pick 44? How drivers choose numbers",
  "Why does the Indianapolis 500 winner drink milk?",
  "Father’s Day ideas for the car Dad sold",
  "How to photograph a lifted truck with a roof tent",
  "How to choose between a car poster and canvas for your garage",
];
const button =
  "rounded-md border border-zinc-600 px-4 py-2 text-sm font-semibold hover:bg-zinc-800 disabled:opacity-40";
const field =
  "mt-1 mb-4 block w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 p-2.5 text-base font-normal text-white disabled:text-zinc-400";
const panel = "min-w-0 rounded-lg border border-zinc-800 bg-zinc-900/60 p-5";
function localTime(at: string | null) {
  if (!at) return "";
  const date = new Date(at);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
async function send(payload: object) {
  const response = await fetch("/api/admin/blog", {
    method: "POST",
    ...(payload instanceof File
      ? { body: payload }
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw new Error(
      data?.error || "Request failed. Check your connection and file size.",
    );
  return data;
}

export function Editor({
  week,
  builds,
  initial,
  initialJobs,
  initialCosts,
  enabled,
}: {
  builds: GalleryBuild[];
  week: string;
  initial: Post[];
  initialJobs: BlogJob[];
  initialCosts: Record<string, PostCosts>;
  enabled: boolean;
}) {
  const [posts, setPosts] = useState(initial);
  const [active, setActive] = useState<Post | null>(null);
  const [content, setContent] = useState(empty);
  const [slug, setSlug] = useState("");
  const [costRef, setCostRef] = useState(() => crypto.randomUUID() as string);
  const [costs, setCosts] = useState(initialCosts);
  const [jobs, setJobs] = useState(initialJobs);
  const [topic, setTopic] = useState("");
  const [imageNote, setImageNote] = useState("");
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState(false);
  const [filter, setFilter] = useState("All");
  const [clock, setClock] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setClock(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 15000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  const cost = costs[costRef];
  const creating = jobs.some(
    (j) => j.status === "running" && j.slug && j.slug === active?.slug,
  );
  const request = (payload: object) =>
    send(payload instanceof File ? payload : { ...payload, costRef });
  async function readCost() {
    const response = await fetch("/api/admin/blog?costs=" + costRef).catch(
      () => null,
    );
    const data = response?.ok ? await response.json().catch(() => null) : null;
    if (data) setCosts((all) => ({ ...all, [costRef]: data.costs }));
  }
  const state = (p: Post) => status(p.publish_at, clock ?? 0);
  const dirty =
    JSON.stringify(content) !== JSON.stringify(active?.content ?? empty) ||
    slug !== (active?.slug ?? "") ||
    date !== localTime(active?.publish_at ?? null);
  useEffect(() => {
    if (!dirty) return;
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);
  function load(p: Post | null) {
    setActive(p);
    setSlug(p?.slug ?? "");
    setCostRef(p?.cost_ref ?? crypto.randomUUID());
    setContent(p?.content ?? empty);
    setDate(localTime(p?.publish_at ?? null));
    setMessage("");
    setPreview(false);
    setTopic("");
    setImageNote("");
  }
  function choose(p: Post | null) {
    if (dirty && !confirm("Discard unsaved changes?")) return;
    load(p);
    window.scrollTo(0, 0);
  }
  function edit(patch: Partial<Article>) {
    setContent({ ...content, ...patch });
    setMessage("");
  }
  async function run(label: string, action: () => Promise<void>) {
    setBusy(label);
    setMessage("");
    try {
      await action();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setBusy("");
      readCost();
    }
  }
  function receive(fresh: Post[]) {
    setPosts((prev) => [
      ...fresh,
      ...prev.filter((p) => !fresh.some((f) => f.slug === p.slug)),
    ]);
    const current = fresh.find((p) => p.slug === active?.slug);
    if (current && !dirty && current.updated_at !== active?.updated_at) {
      setActive(current);
      setContent(current.content);
    }
  }
  function startPost() {
    run("Starting the post…", async () => {
      const { jobs: started } = await request({ action: "start-post", topic });
      setJobs(started);
      setTopic("");
      window.scrollTo(0, 0);
    });
  }
  function openDraft(wanted: string) {
    const post = posts.find((p) => p.slug === wanted);
    if (!post) {
      setMessage("This draft was deleted.");
      return;
    }
    choose(post);
  }
  function generate() {
    if (
      dirty &&
      !confirm("Replace the current unsaved draft with a new article?")
    )
      return;
    run("Researching and writing…", async () => {
      const result: Article = (await request({ action: "generate", topic }))
        .content;
      setContent(result);
      setSlug(
        result.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 100)
          .replace(/^-|-$/g, ""),
      );
      setPreview(false);
      setMessage(
        "Draft generated. Verify the facts, source links and cover before publishing. Save to keep it.",
      );
    });
  }
  function generateImage(change: boolean) {
    const chosen = content.options?.find((o) => o.file === content.image);
    run(
      change ? "Changing the image…" : "Creating the featured image…",
      async () => {
        const { cover } = await request({
          action: "image",
          title: content.title,
          description: content.description,
          category: content.category,
          body: content.body,
          note: imageNote,
          current:
            change && content.image
              ? { file: content.image, alt: chosen?.alt ?? content.alt }
              : null,
        });
        setContent(addCovers(content, [cover], true));
        setImageNote("");
        setMessage("Image ready. Check it, then save the post to keep it.");
      },
    );
  }
  function save(action: "draft" | "schedule" | "publish" | "delete") {
    if (action !== "delete") {
      const valid = (action === "draft" ? workingDraft : article).safeParse(
        content,
      );
      if (!valid.success) {
        setMessage(
          "Check " +
            valid.error.issues[0].path.join(".") +
            " — " +
            valid.error.issues[0].message,
        );
        return;
      }
      if (!slug) {
        setMessage("Choose a URL slug.");
        return;
      }
    }
    if (action === "delete" && !confirm("Permanently delete this draft?"))
      return;
    if (
      action === "draft" &&
      active?.publish_at &&
      !confirm("Take this post offline and cancel any scheduled publication?")
    )
      return;
    if (
      action === "schedule" &&
      active &&
      state(active) === "Published" &&
      !confirm("Hide this live article until the new publication time?")
    )
      return;
    run("Saving…", async () => {
      const scheduled =
        action === "schedule" && date ? new Date(date).toISOString() : "";
      const { post } = await request({
        action,
        slug,
        version: active?.updated_at ?? null,
        content,
        scheduled,
      });
      setPosts((prev) => [
        ...(post ? [post] : []),
        ...prev.filter((p) => p.slug !== slug),
      ]);
      setClock(Date.now());
      load(post ?? null);
      setFilter("All");
      setMessage(post ? status(post.publish_at) + " · Saved" : "Draft deleted");
    });
  }
  const stored = content.image ?? content.studio;
  const contained = Boolean(content.studio && !content.image);
  const image = stored
    ? "/api/admin/blog?file=" + stored
    : photos[content.photo][0];
  const sorted = posts
    .filter((p) => filter === "All" || state(p) === filter)
    .sort((a, b) =>
      filter === "Scheduled"
        ? Date.parse(a.publish_at!) - Date.parse(b.publish_at!)
        : Date.parse(b.updated_at) - Date.parse(a.updated_at),
    );
  return (
    <div className="mx-auto max-w-7xl p-4 text-sm sm:p-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-3xl font-semibold">Blog</h1>
        <button
          className={button}
          disabled={!!busy}
          onClick={() => choose(null)}
        >
          + New post
        </button>
      </div>
      <section className={panel + " mb-5"}>
        <h2 className="font-semibold">Weekly articles · Week of {week}</h2>
        <p className="mt-1 text-zinc-300">
          {enabled
            ? `${posts.filter((p) => p.weekly_slot?.startsWith(week + "/")).length} of 4 received. Mondays at 08:00 UTC, with a Tuesday retry for missing drafts. Only you can approve publication.`
            : "Weekly generation is waiting for OPENAI_API_KEY on the production deployment."}
        </p>
      </section>
      <Jobs
        jobs={jobs}
        setJobs={setJobs}
        onPosts={receive}
        open={openDraft}
        request={request}
        notify={setMessage}
      />
      <div
        role="status"
        className="sticky top-16 z-10 bg-zinc-950 text-amber-200"
      >
        {(busy || message) && <p className="py-3">{busy || message}</p>}
      </div>
      <fieldset
        disabled={!!busy}
        className="grid min-w-0 items-start gap-6 disabled:opacity-70 xl:grid-cols-[270px_minmax(0,1fr)]"
      >
        <aside className={panel}>
          <label>
            Posts · {posts.length}
            <select
              className={field}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              {["All", "Draft", "Scheduled", "Published"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <div className="max-h-60 overflow-y-auto xl:max-h-[65vh]">
            {sorted.map((p) => (
              <button
                key={p.slug}
                className="block w-full break-words border-t border-zinc-800 py-4 text-left hover:text-red-300 aria-pressed:text-red-300"
                aria-pressed={p.slug === active?.slug}
                onClick={() => choose(p)}
              >
                {p.content.title}
                <span className="mt-1 block text-xs text-zinc-400">
                  {p.weekly_slot && "Weekly · "}
                  {clock ? state(p) : "…"}{" "}
                  {clock && p.publish_at
                    ? new Date(p.publish_at).toLocaleString()
                    : ""}
                  {p.cost_ref && costs[p.cost_ref]
                    ? " · AI " + formatUsd(costs[p.cost_ref].total)
                    : ""}
                </span>
              </button>
            ))}
          </div>
        </aside>
        <fieldset
          disabled={creating}
          className="min-w-0 space-y-5 disabled:opacity-70"
        >
          {!active && (
            <section className={panel}>
              <h2 className="mb-3 text-lg font-semibold">
                Create your own post
              </h2>
              <select
                aria-label="Topic ideas"
                className={field}
                value=""
                onChange={(e) => setTopic(e.target.value)}
              >
                <option value="">Browse topic ideas</option>
                {topics.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              <textarea
                aria-label="Topic"
                maxLength={500}
                className={field}
                placeholder="What should we research?"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              />
              <div className="flex flex-wrap gap-3">
                <button
                  className={button + " bg-red-700"}
                  disabled={!enabled || topic.trim().length < 3}
                  onClick={startPost}
                >
                  Create full post
                </button>
                <button
                  className={button}
                  disabled={!enabled || topic.trim().length < 3}
                  onClick={generate}
                >
                  Write article only
                </button>
              </div>
              <p className="mt-2 text-zinc-400">
                {enabled
                  ? "A full post has the article, featured images, article images, car artwork and a product mockup, saved as a draft. It takes several minutes. Usage is billed to your OpenAI and fal.ai accounts."
                  : "Set OPENAI_API_KEY to enable research. You can write manually below."}
              </p>
            </section>
          )}
          {creating && (
            <p className={panel + " text-amber-200"}>
              This post is still being created. You can edit it when it is
              finished.
            </p>
          )}
          {cost && cost.total > 0 && (
            <details className={panel}>
              <summary className="cursor-pointer font-semibold">
                AI cost of this post · {formatUsd(cost.total)}
              </summary>
              <ul className="mt-3 space-y-1 text-zinc-300">
                {cost.kinds.map(({ kind, jobs: count, spend }) => (
                  <li key={kind} className="flex justify-between gap-4">
                    <span>
                      {GENERATION_KIND_LABELS[kind]} × {count}
                    </span>
                    <span className="tabular-nums">{formatUsd(spend)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-zinc-400">
                Estimate, including images you didn&apos;t keep.{" "}
                <a href="/admin/costs" className="underline">
                  All AI costs
                </a>
              </p>
            </details>
          )}
          <section className={panel}>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">
                {active && clock ? state(active) : "New post"}
                {dirty ? " · Unsaved" : ""}
              </h2>
              <button className={button} onClick={() => setPreview(!preview)}>
                {preview ? "Edit article" : "Preview article"}
              </button>
            </div>
            {preview ? (
              <div className="break-words">
                <h1 className="text-3xl font-bold">{content.title}</h1>
                <p className="my-4">{content.description}</p>
                <Image
                  unoptimized
                  width={1200}
                  height={630}
                  src={image}
                  alt={content.alt}
                  className={
                    "mb-8 aspect-[1200/630] w-full bg-zinc-900 " +
                    (contained ? "object-contain" : "object-cover")
                  }
                />
                <Story
                  builds={builds}
                  content={{
                    ...content,
                    sources: content.sources.filter((s) =>
                      /^https:\/\//.test(s.url),
                    ),
                  }}
                />
              </div>
            ) : (
              <>
                <label>
                  Headline
                  <input
                    className={field}
                    maxLength={110}
                    value={content.title}
                    onChange={(e) => edit({ title: e.target.value })}
                  />
                </label>
                <label>
                  URL · /blog/
                  <input
                    disabled={!!active}
                    className={field}
                    maxLength={100}
                    placeholder="lowercase-with-hyphens"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                  />
                </label>
                <label>
                  Category
                  <select
                    className={field}
                    value={content.category}
                    onChange={(e) =>
                      edit({ category: e.target.value as Article["category"] })
                    }
                  >
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Introduction & search description ·{" "}
                  {content.description.length}/260
                  <textarea
                    className={field}
                    maxLength={260}
                    value={content.description}
                    onChange={(e) => edit({ description: e.target.value })}
                  />
                </label>
                <label>
                  Article · Separate paragraphs with blank lines. Use ## for
                  section headings.
                  <textarea
                    className={field + " leading-7"}
                    rows={16}
                    maxLength={30000}
                    value={content.body}
                    onChange={(e) => edit({ body: e.target.value })}
                  />
                </label>
                <h3 className="mb-2 font-semibold">Source links</h3>
                {content.sources.map((s, i) => (
                  <div
                    key={i}
                    className="mb-3 flex flex-wrap items-center gap-2"
                  >
                    {(["title", "url"] as const).map((k) => (
                      <input
                        key={k}
                        className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 p-2"
                        aria-label={"Source " + k}
                        placeholder={
                          k === "title" ? "Source title" : "https://…"
                        }
                        value={s[k]}
                        onChange={(e) =>
                          edit({
                            sources: content.sources.map((v, j) =>
                              j === i ? { ...v, [k]: e.target.value } : v,
                            ),
                          })
                        }
                      />
                    ))}
                    {/^https:\/\//.test(s.url) && (
                      <a target="_blank" rel="noreferrer" href={s.url}>
                        Check ↗
                      </a>
                    )}
                    <button
                      onClick={() =>
                        edit({
                          sources: content.sources.filter((_, j) => j !== i),
                        })
                      }
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <button
                  className={button}
                  disabled={content.sources.length >= 12}
                  onClick={() =>
                    edit({
                      sources: [...content.sources, { url: "", title: "" }],
                    })
                  }
                >
                  Add source
                </button>
                <Figures
                  key={active?.slug ?? "new"}
                  content={content}
                  enabled={enabled}
                  request={request}
                  run={run}
                  notify={setMessage}
                  onChange={(figures) => edit({ figures })}
                />
                <h3 className="mb-3 mt-8 font-semibold">Thumbnail</h3>
                <Image
                  unoptimized
                  width={480}
                  height={252}
                  className={
                    "mb-4 aspect-[1200/630] bg-zinc-900 " +
                    (contained ? "object-contain" : "object-cover")
                  }
                  src={image}
                  alt={content.alt}
                />
                {!!content.options?.length && (
                  <div className="mb-4">
                    <p className="mb-2">AI images · Choose one</p>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {content.options.map((option) => (
                        <button
                          key={option.file}
                          aria-label={"Use image: " + option.alt}
                          aria-pressed={option.file === content.image}
                          className="overflow-hidden rounded-md border-2 border-zinc-700 hover:border-zinc-400 aria-pressed:border-red-500"
                          onClick={() =>
                            edit({ image: option.file, alt: option.alt })
                          }
                        >
                          <Image
                            unoptimized
                            width={240}
                            height={126}
                            className="aspect-[1200/630] w-full object-cover"
                            src={"/api/admin/blog?file=" + option.file}
                            alt=""
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <label>
                  Image prompt · Optional. The headline and article are always
                  used.
                  <textarea
                    className={field}
                    maxLength={500}
                    placeholder="For example: at night in the rain, seen from low at the front"
                    value={imageNote}
                    onChange={(e) => setImageNote(e.target.value)}
                  />
                </label>
                <div className="mb-3 flex flex-wrap gap-3">
                  <button
                    className={button}
                    disabled={!enabled || content.title.trim().length < 3}
                    onClick={() => generateImage(false)}
                  >
                    Generate featured image
                  </button>
                  {content.image && (
                    <button
                      className={button}
                      disabled={!enabled || !imageNote.trim()}
                      onClick={() => generateImage(true)}
                    >
                      Change this image
                    </button>
                  )}
                </div>
                <p className="mb-5 text-zinc-400">
                  {enabled
                    ? "Takes up to a few minutes. Usage is billed to the OpenAI account."
                    : "Set OPENAI_API_KEY to create images."}
                </p>
                <select
                  aria-label="Cover photo"
                  className={field}
                  value={
                    content.image
                      ? "ai"
                      : content.studio
                        ? "studio"
                        : content.photo
                  }
                  onChange={(e) => {
                    const photo = e.target.value as Article["photo"];
                    edit({
                      photo,
                      studio: null,
                      image: null,
                      alt: photos[photo][1],
                    });
                  }}
                >
                  {content.image && (
                    <option disabled value="ai">
                      AI image
                    </option>
                  )}
                  {content.studio && !content.image && (
                    <option disabled value="studio">
                      Studio export
                    </option>
                  )}
                  {Object.entries(photos).map(([k, p]) => (
                    <option key={k} value={k}>
                      {p[1]}
                    </option>
                  ))}
                </select>
                <a
                  href="/admin/studio"
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                >
                  Create car artwork in Motor Element Studio ↗
                </a>
                <label className="mt-3 block">
                  Upload Studio export · up to 4 MB
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className={field}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file)
                        run("Uploading…", async () => {
                          if (file.size > 4000000)
                            throw new Error("Choose a file under 4 MB.");
                          edit({
                            studio: (await request(file)).file,
                            image: null,
                            alt: "",
                          });
                        });
                    }}
                  />
                </label>
                <label>
                  Image description
                  <input
                    className={field}
                    value={content.alt}
                    onChange={(e) => edit({ alt: e.target.value })}
                  />
                </label>
                <Showcase
                  key={(active?.slug ?? "new") + "-print"}
                  content={content}
                  enabled={enabled}
                  request={request}
                  run={run}
                  notify={setMessage}
                  onChange={(showcase) => edit({ showcase })}
                />
                <h3 className="mb-3 mt-8 font-semibold">Product link</h3>
                <label>
                  Featured product
                  <select
                    className={field}
                    value={content.product}
                    onChange={(e) =>
                      edit({ product: e.target.value as Article["product"] })
                    }
                  >
                    {Object.entries(products).map(([k, p]) => (
                      <option key={k} value={k}>
                        {p[0]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Why this product fits
                  <textarea
                    className={field}
                    value={content.pitch}
                    onChange={(e) => edit({ pitch: e.target.value })}
                  />
                </label>
              </>
            )}
          </section>
          <section className={panel}>
            <label>
              Publish date and time ·{" "}
              {clock
                ? Intl.DateTimeFormat().resolvedOptions().timeZone
                : "local time"}
              <input
                type="datetime-local"
                className={field}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <button className={button} onClick={() => save("draft")}>
                {active?.publish_at ? "Move to drafts" : "Save draft"}
              </button>
              <button
                className={button}
                disabled={!date}
                onClick={() => save("schedule")}
              >
                Schedule
              </button>
              <button
                className={button + " bg-red-700"}
                onClick={() => save("publish")}
              >
                {active && state(active) === "Published"
                  ? "Update live post"
                  : "Publish now"}
              </button>
              {active && state(active) === "Published" && (
                <a
                  href={"/blog/" + active.slug}
                  target="_blank"
                  rel="noreferrer"
                >
                  View live ↗
                </a>
              )}
              {active && !active.publish_at && (
                <button className="text-red-300" onClick={() => save("delete")}>
                  Delete draft
                </button>
              )}
            </div>
          </section>
        </fieldset>
      </fieldset>
    </div>
  );
}
