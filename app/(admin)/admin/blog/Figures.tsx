"use client";
import { useState } from "react";
import Image from "next/image";
import {
  FIGURES_MAX,
  addVersion,
  chosenVersion,
  figuresWanted,
  sectionNames,
  type Article,
  type Figure,
} from "@/lib/blog/model";

const button =
  "rounded-md border border-zinc-600 px-4 py-2 text-sm font-semibold hover:bg-zinc-800 disabled:opacity-40";
const field =
  "mt-1 mb-4 block w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 p-2.5 text-base font-normal text-white";
const fileUrl = (file: string) => "/api/admin/blog?file=" + file;

export function Figures({
  content,
  enabled,
  request,
  run,
  notify,
  onChange,
}: {
  content: Article;
  enabled: boolean;
  request: (payload: object) => Promise<{
    figures?: Figure[];
    version?: Figure["versions"][number];
  }>;
  run: (label: string, action: () => Promise<void>) => void;
  notify: (message: string) => void;
  onChange: (figures: Figure[]) => void;
}) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const figures = content.figures ?? [];
  const names = sectionNames(content.body);
  const wanted = figuresWanted(content.body);
  const ready =
    enabled &&
    content.title.trim().length >= 3 &&
    content.body.trim().length > 0;
  const story = {
    title: content.title,
    description: content.description,
    category: content.category,
    body: content.body,
  };
  const versions = figures.flatMap((f) => f.versions);
  const context = {
    shown: [content.alt, ...versions.map((v) => v.alt)].slice(0, 40),
    usedSources: versions
      .flatMap((v) => (v.credit ? [v.credit.sourceUrl] : []))
      .slice(0, 40),
  };
  const replace = (item: Figure) =>
    onChange(figures.map((f) => (f.id === item.id ? item : f)));
  const done = () =>
    notify("Image ready. Check it, then save the post to keep it.");

  function add(count: number) {
    run("Finding and creating images…", async () => {
      const result = await request({
        action: "figures",
        ...story,
        ...context,
        count,
        mode: "auto",
        note: "",
      });
      const added = result.figures ?? [];
      onChange([...figures, ...added].slice(0, FIGURES_MAX));
      if (added.length < count)
        notify(
          `${added.length} of ${count} images are ready. Add the rest with "Add another image".`,
        );
      else done();
    });
  }

  function regenerate(item: Figure, mode: "photo" | "ai") {
    run(
      mode === "photo" ? "Looking for a real photo…" : "Creating the image…",
      async () => {
        const result = await request({
          action: "figures",
          ...story,
          ...context,
          count: 1,
          mode,
          section: Math.min(item.section, names.length - 1),
          note: notes[item.id] ?? "",
        });
        const made = result.figures?.[0];
        if (!made) throw new Error("No image was returned. Please try again.");
        replace(addVersion(item, made.versions[0]));
        done();
      },
    );
  }

  function change(item: Figure) {
    const { file, alt } = chosenVersion(item);
    run("Changing the image…", async () => {
      const { version } = await request({
        action: "figure-change",
        ...story,
        note: notes[item.id] ?? "",
        current: { file, alt },
      });
      if (!version) throw new Error("No image was returned. Please try again.");
      replace(addVersion(item, version));
      setNotes((all) => ({ ...all, [item.id]: "" }));
      done();
    });
  }

  return (
    <section className="mt-8">
      <h3 className="mb-1 font-semibold">Images in the article</h3>
      <p className="mb-4 text-zinc-400">
        Real photos from Wikimedia Commons are tried first and credited under
        the picture. If none fits, an AI image is created. Check that the car
        and the credit are right.
      </p>
      {figures.map((item, i) => {
        const current = chosenVersion(item);
        const note = notes[item.id] ?? "";
        return (
          <div
            key={item.id}
            role="group"
            aria-label={"Article image " + (i + 1)}
            className="mb-5 rounded-md border border-zinc-800 p-4"
          >
            <Image
              unoptimized
              width={current.width}
              height={current.height}
              className="mb-2 h-auto w-full max-w-lg bg-zinc-900"
              src={fileUrl(current.file)}
              alt={current.alt}
            />
            <p className="mb-4 break-words text-zinc-400">
              {current.credit ? (
                <>
                  Real photo by {current.credit.author},{" "}
                  {current.credit.license} ·{" "}
                  <a
                    className="underline"
                    href={current.credit.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Check source ↗
                  </a>
                </>
              ) : (
                "AI image"
              )}
            </p>
            {item.versions.length > 1 && (
              <div className="mb-4 grid grid-cols-3 gap-3 sm:grid-cols-5">
                {item.versions.map((v) => (
                  <button
                    key={v.file}
                    aria-label={"Use image: " + v.alt}
                    aria-pressed={v.file === current.file}
                    className="overflow-hidden rounded-md border-2 border-zinc-700 hover:border-zinc-400 aria-pressed:border-red-500"
                    onClick={() => replace({ ...item, file: v.file })}
                  >
                    <Image
                      unoptimized
                      width={160}
                      height={90}
                      className="aspect-video w-full object-cover"
                      src={fileUrl(v.file)}
                      alt=""
                    />
                  </button>
                ))}
              </div>
            )}
            <label>
              Section
              <select
                className={field}
                value={Math.min(item.section, names.length - 1)}
                onChange={(e) =>
                  replace({ ...item, section: Number(e.target.value) })
                }
              >
                {names.map((name, n) => (
                  <option key={n} value={n}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Image description
              <input
                className={field}
                maxLength={200}
                value={current.alt}
                onChange={(e) =>
                  replace({
                    ...item,
                    versions: item.versions.map((v) =>
                      v.file === current.file
                        ? { ...v, alt: e.target.value }
                        : v,
                    ),
                  })
                }
              />
            </label>
            <label>
              Prompt · Optional
              <textarea
                className={field}
                maxLength={500}
                placeholder="For example: the interior, or the car on track"
                value={note}
                onChange={(e) =>
                  setNotes({ ...notes, [item.id]: e.target.value })
                }
              />
            </label>
            <div className="flex flex-wrap gap-3">
              <button
                className={button}
                disabled={!ready}
                onClick={() => regenerate(item, "photo")}
              >
                Find another real photo
              </button>
              <button
                className={button}
                disabled={!ready}
                onClick={() => regenerate(item, "ai")}
              >
                Create a new AI image
              </button>
              {!current.credit && (
                <button
                  className={button}
                  disabled={!ready || !note.trim()}
                  onClick={() => change(item)}
                >
                  Change this image
                </button>
              )}
              <button
                className="px-2 text-red-300"
                onClick={() =>
                  onChange(figures.filter((f) => f.id !== item.id))
                }
              >
                Remove
              </button>
            </div>
          </div>
        );
      })}
      {figures.length < FIGURES_MAX && (
        <button
          className={button}
          disabled={!ready}
          onClick={() => add(figures.length ? 1 : wanted)}
        >
          {figures.length
            ? "Add another image"
            : `Create ${wanted} article images`}
        </button>
      )}
    </section>
  );
}
