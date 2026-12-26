"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Loader2, Trash2 } from "lucide-react";
import { createCarAction, deleteCarAction, saveCarAction } from "@/app/(admin)/admin/cars/actions";
import { AdminPage } from "@/components/admin/ui/AdminPage";
import { ConfirmDialog } from "@/components/admin/ui/ConfirmDialog";
import { FormMessage, TextField, TextareaField } from "@/components/admin/ui/Form";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass, inputClass, labelClass } from "@/components/admin/ui/classes";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import type { FormState } from "@/lib/admin/action";
import { carPath, publishProblems, slugFromName, type CarDraft, type CarImage, type CarPage } from "@/lib/cars/model";
import { PRODUCT_TYPES, type ProductType } from "@/types/product";
import { CarImageField } from "./CarImageField";

const EMPTY_CAR: CarDraft = {
  slug: "",
  name: "",
  short_name: "",
  intro: "",
  seo_title: "",
  seo_description: "",
  gift_copy: "",
  generations: [{ name: "", tip: "" }],
  images: { products: {} },
};

const PRODUCT_LABELS: Record<ProductType, string> = {
  "t-shirt": "T-shirt",
  hoodie: "Hoodie",
  mug: "Mug",
  poster: "Poster",
  canvas: "Canvas",
};

const MAX_GENERATIONS = 12;

function draftOf(car: CarPage): CarDraft {
  const { slug, name, short_name, intro, seo_title, seo_description, gift_copy, generations, images } = car;
  return { slug, name, short_name, intro, seo_title, seo_description, gift_copy, generations, images };
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="border border-border bg-obsidian p-5">
      <h2 className="font-heading text-2xl uppercase text-white">{title}</h2>
      {description && <p className="mt-1 font-body text-sm text-muted">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function CarEditor({ initial }: { initial?: CarPage }) {
  const router = useRouter();
  const [car, setCar] = useState<CarDraft>(() => (initial ? draftOf(initial) : EMPTY_CAR));
  const [stored, setStored] = useState(() => JSON.stringify(car));
  const [saved, setSaved] = useState(initial);
  const [state, setState] = useState<FormState>(null);
  const [confirming, setConfirming] = useState<"publish" | "unpublish" | "delete" | null>(null);
  const create = useAdminAction(createCarAction);
  const save = useAdminAction(saveCarAction);
  const remove = useAdminAction(deleteCarAction);

  const published = !!saved?.published_at;
  const pending = create.pending || save.pending || remove.pending;
  const dirty = JSON.stringify(car) !== stored;
  const problems = publishProblems(car);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const change = (changes: Partial<CarDraft>) => setCar((current) => ({ ...current, ...changes }));
  const changeImage = (key: "before" | "after" | "cutout" | "gift", image?: CarImage) =>
    setCar((current) => ({ ...current, images: { ...current.images, [key]: image } }));
  const changeProductImage = (type: ProductType, image?: CarImage) =>
    setCar((current) => {
      const products = { ...current.images.products };
      if (image) products[type] = image;
      else delete products[type];
      return { ...current, images: { ...current.images, products } };
    });
  const changeName = (name: string) =>
    setCar((current) => ({
      ...current,
      name,
      slug: !saved && current.slug === slugFromName(current.name) ? slugFromName(name) : current.slug,
    }));

  const field = (key: "name" | "slug" | "short_name" | "intro" | "seo_title" | "seo_description" | "gift_copy") => ({
    name: key,
    state,
    value: car[key],
    onChange: (event: { target: { value: string } }) => change({ [key]: event.target.value }),
  });

  const changeGeneration = (index: number, changes: Partial<CarDraft["generations"][number]>) =>
    change({ generations: car.generations.map((entry, at) => (at === index ? { ...entry, ...changes } : entry)) });
  const moveGeneration = (index: number, step: -1 | 1) => {
    const generations = [...car.generations];
    [generations[index], generations[index + step]] = [generations[index + step], generations[index]];
    change({ generations });
  };

  const submit = async (publish: boolean) => {
    const sent = JSON.stringify(car);
    const result = saved
      ? await save.run({ ...car, id: saved.id, version: saved.updated_at, published: publish })
      : await create.run(car);
    setConfirming(null);
    setState(result);
    if (!result.ok) return;
    setStored(sent);
    if (saved) {
      setSaved({ ...saved, ...result.data });
      router.refresh();
    } else {
      router.replace(`/admin/cars/${result.data.id}`);
    }
  };

  const deleteCar = async () => {
    if (!saved) return;
    const result = await remove.run({ id: saved.id });
    setConfirming(null);
    if (!result.ok) return;
    setStored(JSON.stringify(car));
    router.replace("/admin/cars");
  };

  return (
    <AdminPage
      title={car.name || "New car"}
      description={
        <span className="flex flex-wrap items-center gap-3">
          <Link href="/admin/cars" className="text-white underline underline-offset-4">
            All cars
          </Link>
          <StatusBadge tone={published ? "success" : "neutral"}>{published ? "Published" : "Draft"}</StatusBadge>
          {dirty && <span>Unsaved changes</span>}
        </span>
      }
      actions={
        <>
          {saved && (
            <a
              href={published && !dirty ? carPath(saved.slug) : `/cars/preview/${saved.id}`}
              target="_blank"
              rel="noreferrer"
              className={buttonClass.secondary}
            >
              {published && !dirty ? "View page" : "Preview saved"}
            </a>
          )}
          {saved && (
            <button
              type="button"
              disabled={pending || (!published && problems.length > 0)}
              onClick={() => setConfirming(published ? "unpublish" : "publish")}
              className={buttonClass.secondary}
            >
              {published ? "Unpublish" : "Publish"}
            </button>
          )}
          <button
            type="button"
            disabled={pending || !dirty}
            onClick={() => submit(published)}
            className={buttonClass.primary}
          >
            {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {published ? "Save changes" : "Save draft"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <FormMessage state={state} />
        {problems.length > 0 && (
          <div className="border border-border bg-obsidian px-5 py-4 font-body text-sm text-muted">
            <p className="text-white">{published ? "This page needs all of these:" : "Before you can publish:"}</p>
            <ul className="mt-2 list-disc pl-5">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </div>
        )}

        <Section title="Car">
          <div className="grid gap-5 md:grid-cols-3">
            <TextField
              label="Name"
              hint="Make and model, such as Toyota Supra"
              maxLength={60}
              {...field("name")}
              onChange={(event) => changeName(event.target.value)}
            />
            <TextField label="Short name" hint="Used in headings, such as Supra" maxLength={40} {...field("short_name")} />
            <TextField
              label="Page address"
              hint={published ? "Unpublish the car to change this" : `motorelement.com${carPath(car.slug || "toyota-supra")}`}
              maxLength={80}
              readOnly={published}
              {...field("slug")}
            />
          </div>
        </Section>

        <Section title="Photo and artwork" description="Images are saved privately until the car is published.">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <CarImageField
              label="Before photo"
              hint="Required. The customer's photo, cropped to 4:3."
              image={car.images.before}
              onChange={(image) => changeImage("before", image)}
            />
            <CarImageField
              label="After artwork"
              hint="Required. The artwork made from it, cropped to 4:3. Also the tile on the cars page."
              image={car.images.after}
              onChange={(image) => changeImage("after", image)}
            />
            <CarImageField
              label="Artwork cut-out"
              hint="A transparent PNG or WebP. Shown on blank products that have no photo."
              image={car.images.cutout}
              cutout
              onChange={(image) => changeImage("cutout", image)}
            />
            <CarImageField
              label="Gift photo"
              hint="Optional. Shown beside the gift advice, square or cropped to 3:2. The artwork is used without it."
              image={car.images.gift}
              onChange={(image) => changeImage("gift", image)}
            />
          </div>
        </Section>

        <Section
          title="Product photos"
          description="Optional. Only add photos that show this car. A wide photo becomes the large first tile."
        >
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            {PRODUCT_TYPES.map((type) => (
              <CarImageField
                key={type}
                label={PRODUCT_LABELS[type]}
                hint="A real product with this car on it."
                image={car.images.products[type]}
                onChange={(image) => changeProductImage(type, image)}
              />
            ))}
          </div>
        </Section>

        <Section title="Words on the page">
          <div className="grid gap-5 md:grid-cols-2">
            <TextareaField label="Introduction" hint={`${car.intro.length} of 400`} maxLength={400} {...field("intro")} />
            <TextareaField
              label="Gift advice"
              hint={`${car.gift_copy.length} of 400`}
              maxLength={400}
              {...field("gift_copy")}
            />
          </div>
        </Section>

        <Section title="Generations" description="Each one needs a name and a tip for taking its photo.">
          <ol className="flex flex-col gap-4">
            {car.generations.map((generation, index) => (
              <li key={index} className="grid gap-3 border border-border p-4 md:grid-cols-[1fr_3fr_auto] md:items-end">
                <label className="flex flex-col gap-1.5">
                  <span className={labelClass}>Name</span>
                  <input
                    value={generation.name}
                    maxLength={60}
                    onChange={(event) => changeGeneration(index, { name: event.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="flex flex-col gap-1.5">
                  <span className={labelClass}>Photo tip</span>
                  <input
                    value={generation.tip}
                    maxLength={240}
                    onChange={(event) => changeGeneration(index, { tip: event.target.value })}
                    className={inputClass}
                  />
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    aria-label={`Move generation ${index + 1} up`}
                    disabled={index === 0}
                    onClick={() => moveGeneration(index, -1)}
                    className={`${buttonClass.ghost} h-10`}
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move generation ${index + 1} down`}
                    disabled={index === car.generations.length - 1}
                    onClick={() => moveGeneration(index, 1)}
                    className={`${buttonClass.ghost} h-10`}
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove generation ${index + 1}`}
                    onClick={() => change({ generations: car.generations.filter((_, at) => at !== index) })}
                    className={`${buttonClass.ghost} h-10`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <button
            type="button"
            disabled={car.generations.length >= MAX_GENERATIONS}
            onClick={() => change({ generations: [...car.generations, { name: "", tip: "" }] })}
            className={`${buttonClass.secondary} mt-4`}
          >
            Add generation
          </button>
        </Section>

        <Section title="Search results" description="What Google and shared links show.">
          <div className="grid gap-5 md:grid-cols-2">
            <TextField label="Title" hint={`${car.seo_title.length} of 80`} maxLength={80} {...field("seo_title")} />
            <TextareaField
              label="Description"
              hint={`${car.seo_description.length} of 200`}
              maxLength={200}
              {...field("seo_description")}
            />
          </div>
        </Section>

        {saved && !published && (
          <div>
            <button type="button" disabled={pending} onClick={() => setConfirming("delete")} className={buttonClass.danger}>
              Delete draft
            </button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirming === "publish"}
        title={`Publish ${car.name}?`}
        description="Your changes are saved and the page goes live for everyone."
        confirmLabel="Publish"
        pending={save.pending}
        onConfirm={() => submit(true)}
        onCancel={() => setConfirming(null)}
      />
      <ConfirmDialog
        open={confirming === "unpublish"}
        title={`Unpublish ${car.name}?`}
        description="Your changes are saved, and the page and its images stop working for customers. You can publish it again."
        confirmLabel="Unpublish"
        pending={save.pending}
        onConfirm={() => submit(false)}
        onCancel={() => setConfirming(null)}
      />
      <ConfirmDialog
        open={confirming === "delete"}
        title={`Delete ${car.name}?`}
        description="This deletes the draft and its uploaded images. It can't be undone."
        confirmLabel="Delete draft"
        tone="danger"
        pending={remove.pending}
        onConfirm={deleteCar}
        onCancel={() => setConfirming(null)}
      />
    </AdminPage>
  );
}
