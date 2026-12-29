"use client";
import { useState } from "react";
import Image from "next/image";
import {
  BACKGROUND_PRESETS,
  FLAG_PRESETS,
  cornerBadge,
} from "@/components/shop/customizer/constants";
import {
  products,
  showcaseFonts,
  showcaseLayouts,
  showcaseProducts,
  showcaseSources,
  type Article,
  type Showcase as Show,
  type ShowcaseDesign,
  type ShowcaseSource,
} from "@/lib/blog/model";

const button =
  "rounded-md border border-zinc-600 px-4 py-2 text-sm font-semibold hover:bg-zinc-800 disabled:opacity-40";
const field =
  "mt-1 mb-4 block w-full min-w-0 rounded-md border border-zinc-700 bg-zinc-950 p-2.5 text-base font-normal text-white";
const fileUrl = (file: string) => "/api/admin/blog?file=" + file;
const name = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).replace(/-/g, " ");

export function Showcase({
  content,
  enabled,
  request,
  run,
  notify,
  onChange,
}: {
  content: Article;
  enabled: boolean;
  request: (payload: object) => Promise<{ showcase?: Show }>;
  run: (label: string, action: () => Promise<void>) => void;
  notify: (message: string) => void;
  onChange: (showcase: Show | null) => void;
}) {
  const show = content.showcase ?? null;
  const [picked, setPicked] = useState(show?.source.file ?? "");
  const [draft, setDraft] = useState<ShowcaseDesign | null>(
    show?.design ?? null,
  );
  const [carName, setCarName] = useState(show?.car.name ?? "");
  const [note, setNote] = useState("");
  const sources = showcaseSources(content);
  const chosen = sources.find((s) => s.file === picked);
  const ready =
    enabled &&
    sources.length > 0 &&
    content.title.trim().length >= 3 &&
    content.body.trim().length > 0;
  const product = draft ? showcaseProducts[draft.product] : null;
  const apparel = product?.type === "t-shirt" || product?.type === "hoodie";

  function accept(next: Show) {
    onChange(next);
    setDraft(next.design);
    setCarName(next.car.name);
    setPicked(next.source.file);
  }

  async function finish(current: Show) {
    const result = await request({
      action: "showcase-mockup",
      current,
      note,
    });
    if (!result.showcase)
      throw new Error("No mockup was returned. Please try again.");
    accept(result.showcase);
    notify(
      "Artwork and mockup ready. Check the car, the text and the print, then save the post to keep them.",
    );
  }

  function draw(from: ShowcaseSource[]) {
    run("Drawing the car, then the mockup. This takes a few minutes…", async () => {
      const samePhoto =
        from.length === 1 && from[0].file === show?.source.file;
      const result = await request({
        action: "showcase-draw",
        title: content.title,
        description: content.description,
        category: content.category,
        body: content.body,
        sources: from,
        product: draft?.product ?? content.product,
        ...(samePhoto && draft ? { design: draft } : {}),
      });
      if (!result.showcase)
        throw new Error("No artwork was returned. Please try again.");
      accept(result.showcase);
      await finish(result.showcase);
    });
  }

  function update() {
    if (!show || !draft) return;
    run("Updating the artwork and mockup…", () =>
      finish({
        ...show,
        car: { ...show.car, name: carName.trim() || show.car.name },
        design: draft,
      }),
    );
  }

  const change = (patch: Partial<ShowcaseDesign>) =>
    setDraft((d) => (d ? { ...d, ...patch } : d));
  const pictures = show
    ? ([
        ["artwork", "Artwork", show.artwork],
        ["mockup", "Mockup", show.mockup],
      ] as const)
    : [];

  return (
    <section className="mt-8">
      <h3 className="mb-1 font-semibold">From photo to print</h3>
      <p className="mb-4 text-zinc-400">
        Draws the car from the featured image or an article image, then shows
        it on a product. The mockup is an AI photo, so check that the car,
        text and print match the artwork.
      </p>
      {pictures.map(
        ([key, label, picture]) =>
          picture && (
            <div key={key} className="mb-2">
              <Image
                unoptimized
                width={key === "mockup" ? 1536 : 1200}
                height={key === "mockup" ? 1024 : 1200}
                className="mb-2 h-auto w-full max-w-lg bg-zinc-900"
                src={fileUrl(picture.file)}
                alt={picture.alt}
              />
              <label>
                {label} description
                <input
                  className={field}
                  maxLength={200}
                  value={picture.alt}
                  onChange={(e) =>
                    show &&
                    onChange({
                      ...show,
                      [key]: { ...picture, alt: e.target.value },
                    })
                  }
                />
              </label>
            </div>
          ),
      )}
      {show && !show.mockup && (
        <p className="mb-4 text-amber-300">
          The mockup is missing. Update the artwork and mockup to make it.
        </p>
      )}
      <label>
        Car photo
        <select
          className={field}
          value={chosen ? picked : ""}
          onChange={(e) => setPicked(e.target.value)}
        >
          <option value="">Pick the best one for me</option>
          {sources.map((s, i) => (
            <option key={s.file} value={s.file}>
              {s.file === content.image ? "Featured image" : "Image " + (i + 1)}
              : {s.alt}
            </option>
          ))}
        </select>
      </label>
      {!sources.length && (
        <p className="mb-4 text-zinc-400">
          Create a featured image or an article image first. Photos under a
          share-alike licence can&apos;t be used for artwork.
        </p>
      )}
      {show && draft && product && (
        <>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <label>
              Product
              <select
                className={field}
                value={draft.product}
                onChange={(e) => {
                  const next = e.target.value as ShowcaseDesign["product"];
                  const colors: readonly string[] =
                    showcaseProducts[next].colors;
                  change({
                    product: next,
                    color: colors.includes(draft.color) ? draft.color : "black",
                  });
                }}
              >
                {Object.keys(showcaseProducts).map((key) => (
                  <option key={key} value={key}>
                    {products[key as ShowcaseDesign["product"]][0]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Product color
              <select
                className={field}
                value={draft.color}
                onChange={(e) =>
                  change({ color: e.target.value as ShowcaseDesign["color"] })
                }
              >
                {product.colors.map((color) => (
                  <option key={color} value={color}>
                    {name(color)}
                  </option>
                ))}
              </select>
            </label>
            {apparel && (
              <label className="sm:col-span-2">
                Layout
                <select
                  className={field}
                  value={draft.layout}
                  onChange={(e) =>
                    change({
                      layout: e.target.value as ShowcaseDesign["layout"],
                    })
                  }
                >
                  {Object.entries(showcaseLayouts)
                    .filter(
                      ([key]) =>
                        key !== "back-badge" ||
                        cornerBadge("badge-" + show.car.make),
                    )
                    .map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <label>
              Background
              <select
                className={field}
                value={draft.background}
                onChange={(e) => change({ background: e.target.value })}
              >
                <optgroup label="Scenes">
                  {BACKGROUND_PRESETS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Flags">
                  {FLAG_PRESETS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            <label>
              Font
              <select
                className={field}
                value={draft.font}
                onChange={(e) =>
                  change({ font: e.target.value as ShowcaseDesign["font"] })
                }
              >
                {Object.keys(showcaseFonts).map((font) => (
                  <option key={font} value={font}>
                    {name(font)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Main text · Optional
              <input
                className={field}
                maxLength={24}
                value={draft.title}
                onChange={(e) => change({ title: e.target.value })}
              />
            </label>
            <label>
              Second line · Optional
              <input
                className={field}
                maxLength={24}
                value={draft.subtitle}
                onChange={(e) => change({ subtitle: e.target.value })}
              />
            </label>
            <label className="sm:col-span-2">
              Car name for the heading and descriptions
              <input
                className={field}
                maxLength={60}
                value={carName}
                onChange={(e) => setCarName(e.target.value)}
              />
            </label>
          </div>
          <label>
            Mockup prompt · Optional
            <textarea
              className={field}
              maxLength={500}
              placeholder="For example: at sunset by the sea"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </>
      )}
      <div className="flex flex-wrap gap-3">
        {show && (
          <button className={button} disabled={!enabled} onClick={update}>
            Update artwork and mockup
          </button>
        )}
        <button
          className={button}
          disabled={!ready}
          onClick={() => draw(chosen ? [chosen] : sources)}
        >
          {show ? "Redraw the car" : "Create artwork and mockup"}
        </button>
        {show && (
          <button
            className="px-2 text-red-300"
            onClick={() => {
              onChange(null);
              setDraft(null);
              setPicked("");
            }}
          >
            Remove
          </button>
        )}
      </div>
    </section>
  );
}
