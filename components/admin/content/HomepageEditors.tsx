"use client";

import { useRef, useState, type ChangeEvent } from "react";
import Image from "next/image";
import { ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase/client";
import { SITE_CONTENT_BUCKET, SITE_IMAGE_MAX_BYTES, SITE_IMAGE_TYPES } from "@/lib/content/images";
import type { ContentData, ContentImage, IconCard } from "@/lib/content/schemas";
import { buttonClass, labelClass } from "@/components/admin/ui/classes";
import {
  EditorCard,
  IconSelect,
  MoveButtons,
  SaveBar,
  TextInput,
  moveItem,
  useContentEditor,
} from "./fields";

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

async function readDimensions(file: File) {
  const bitmap = await createImageBitmap(file);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}

function ImagePicker({
  label,
  hint,
  image,
  onChange,
  disabled,
}: {
  label: string;
  hint: string;
  image: ContentImage;
  onChange: (image: ContentImage) => void;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!SITE_IMAGE_TYPES.includes(file.type)) {
      toast.error("Use a JPG, PNG or WebP image.");
      return;
    }
    if (file.size > SITE_IMAGE_MAX_BYTES) {
      toast.error("Images must be 10 MB or smaller.");
      return;
    }
    setUploading(true);
    try {
      const { width, height } = await readDimensions(file);
      const path = `hero/${crypto.randomUUID()}.${EXTENSIONS[file.type]}`;
      const { error } = await supabase.storage
        .from(SITE_CONTENT_BUCKET)
        .upload(path, file, { contentType: file.type, upsert: false });
      if (error) {
        toast.error(`Upload failed: ${error.message}`);
        return;
      }
      const { data } = supabase.storage.from(SITE_CONTENT_BUCKET).getPublicUrl(path);
      onChange({ src: data.publicUrl, width, height });
      toast.success("Image uploaded. Save to publish it.");
    } catch {
      toast.error("Could not read that image.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <p className={labelClass}>{label}</p>
      <div className="relative aspect-video overflow-hidden border border-border bg-carbon">
        <Image src={image.src} alt="" fill unoptimized className="object-contain" />
      </div>
      <p className="font-body text-xs text-muted">
        {image.width} × {image.height}px · {hint}
      </p>
      <input
        ref={input}
        type="file"
        accept={SITE_IMAGE_TYPES.join(",")}
        onChange={upload}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={disabled || uploading}
        className={`${buttonClass.secondary} self-start`}
      >
        {uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ImagePlus className="h-4 w-4" aria-hidden />}
        Replace image
      </button>
    </div>
  );
}

export function HeroEditor({ initial }: { initial: ContentData<"hero"> }) {
  const { value, update, dirty, pending, save } = useContentEditor("hero", initial);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 md:grid-cols-2">
        <TextInput
          label="Eyebrow (part of the H1, keep the SEO phrase)"
          value={value.eyebrow}
          onChange={(eyebrow) => update({ eyebrow })}
          maxLength={120}
        />
        <TextInput label="Note under the button" value={value.note} onChange={(note) => update({ note })} maxLength={120} hint="Leave empty to hide." />
        <TextInput label="Headline line 1" value={value.line1} onChange={(line1) => update({ line1 })} maxLength={40} />
        <TextInput label="Headline line 2 (red)" value={value.line2} onChange={(line2) => update({ line2 })} maxLength={40} />
        <TextInput label="Headline line 3" value={value.line3} onChange={(line3) => update({ line3 })} maxLength={40} />
        <TextInput label="Image alt text" value={value.alt} onChange={(alt) => update({ alt })} maxLength={200} />
      </div>
      <TextInput label="Paragraph" value={value.body} onChange={(body) => update({ body })} maxLength={400} rows={3} />
      <div className="grid gap-6 md:grid-cols-2">
        <ImagePicker
          label="Mobile image"
          hint="Square works best (e.g. 1024 × 1024). Keep it under ~300 KB for speed."
          image={value.mobileImage}
          onChange={(mobileImage) => update({ mobileImage })}
          disabled={pending}
        />
        <ImagePicker
          label="Desktop image"
          hint="Wide, at least 1920px across. Text sits over the left side."
          image={value.desktopImage}
          onChange={(desktopImage) => update({ desktopImage })}
          disabled={pending}
        />
      </div>
      <SaveBar dirty={dirty} pending={pending} onSave={save} />
    </div>
  );
}

export function HowItWorksEditor({ initial }: { initial: ContentData<"how_it_works"> }) {
  const { value, update, dirty, pending, save } = useContentEditor("how_it_works", initial);
  const setStep = (index: number, patch: Partial<ContentData<"how_it_works">["steps"][number]>) =>
    update({ steps: value.steps.map((step, i) => (i === index ? { ...step, ...patch } : step)) });

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 md:grid-cols-2">
        <TextInput label="Eyebrow" value={value.eyebrow} onChange={(eyebrow) => update({ eyebrow })} maxLength={60} />
        <TextInput label="Title" value={value.title} onChange={(title) => update({ title })} maxLength={80} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {value.steps.map((step, index) => (
          <EditorCard key={index} title={`Step ${String(index + 1).padStart(2, "0")}`}>
            <MoveButtons
              index={index}
              count={value.steps.length}
              label={`step ${index + 1}`}
              onMove={(from, to) => update({ steps: moveItem(value.steps, from, to) })}
            />
            <TextInput label="Title" value={step.title} onChange={(title) => setStep(index, { title })} maxLength={40} />
            <TextInput label="Description" value={step.description} onChange={(description) => setStep(index, { description })} maxLength={300} rows={4} />
            <IconSelect value={step.icon} onChange={(icon) => setStep(index, { icon })} />
          </EditorCard>
        ))}
      </div>
      <SaveBar dirty={dirty} pending={pending} onSave={save} />
    </div>
  );
}

export function IconCardsEditor({
  cards,
  onChange,
  noun,
}: {
  cards: IconCard[];
  onChange: (cards: IconCard[]) => void;
  noun: string;
}) {
  const setCard = (index: number, patch: Partial<IconCard>) =>
    onChange(cards.map((card, i) => (i === index ? { ...card, ...patch } : card)));

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {cards.map((card, index) => (
        <EditorCard key={index} title={`${noun} ${index + 1}`}>
          <MoveButtons
            index={index}
            count={cards.length}
            label={`${noun.toLowerCase()} ${index + 1}`}
            onMove={(from, to) => onChange(moveItem(cards, from, to))}
          />
          <TextInput label="Title" value={card.title} onChange={(title) => setCard(index, { title })} maxLength={80} />
          <TextInput label="Line" value={card.description} onChange={(description) => setCard(index, { description })} maxLength={300} rows={2} />
          <IconSelect value={card.icon} onChange={(icon) => setCard(index, { icon })} />
        </EditorCard>
      ))}
    </div>
  );
}

export function TrustStripEditor({ initial }: { initial: ContentData<"trust_strip"> }) {
  const { value, update, dirty, pending, save } = useContentEditor("trust_strip", initial);

  return (
    <div className="flex flex-col gap-6">
      <IconCardsEditor cards={value.items} onChange={(items) => update({ items })} noun="Item" />
      <SaveBar dirty={dirty} pending={pending} onSave={save} />
    </div>
  );
}

export function CtaBannerEditor({ initial }: { initial: ContentData<"cta_banner"> }) {
  const { value, update, dirty, pending, save } = useContentEditor("cta_banner", initial);

  return (
    <div className="flex flex-col gap-4">
      <TextInput label="Heading" value={value.title} onChange={(title) => update({ title })} maxLength={80} />
      <TextInput label="Paragraph" value={value.body} onChange={(body) => update({ body })} maxLength={300} rows={3} />
      <p className="font-body text-xs text-muted">Shown at the bottom of the homepage and the About page.</p>
      <SaveBar dirty={dirty} pending={pending} onSave={save} />
    </div>
  );
}
