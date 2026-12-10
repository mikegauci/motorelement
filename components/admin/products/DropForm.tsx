"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useFormState } from "react-dom";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createDropAction, saveDropAction } from "@/app/(admin)/admin/products/actions";
import type { FormState } from "@/lib/admin/action";
import { supabase } from "@/lib/supabase/client";
import {
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_TYPES,
  PRODUCT_IMAGES_BUCKET,
  productImagePathPrefix,
} from "@/lib/products/images";
import { BACKGROUND_PRESETS } from "@/components/shop/customizer/constants";
import type { ProductDrop } from "@/types/drop";
import { FormMessage, SubmitButton, TextField } from "@/components/admin/ui/Form";
import { useFormResult } from "@/components/admin/ui/useFormResult";
import { buttonClass, inputClass, labelClass } from "@/components/admin/ui/classes";

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toIso(local: string) {
  if (!local) return "";
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function fieldError(state: FormState, name: string) {
  return state && !state.ok ? state.fieldErrors?.[name]?.[0] : undefined;
}

export function DropForm(
  props:
    | { mode: "create"; sourceId: string; sourceName: string }
    | { mode: "edit"; productId: string; drop: ProductDrop }
) {
  const router = useRouter();
  const editing = props.mode === "edit";
  const action = editing ? saveDropAction : createDropAction;
  const [state, formAction] = useFormState<FormState, FormData>(action, null);
  const drop = editing ? props.drop : null;

  const [from, setFrom] = useState(() => toLocalInput(drop?.availableFrom ?? null));
  const [until, setUntil] = useState(() => toLocalInput(drop?.availableUntil ?? null));
  const [backgroundUrl, setBackgroundUrl] = useState(
    drop?.backgroundUrl ?? BACKGROUND_PRESETS[0].src
  );
  const [label, setLabel] = useState(drop?.backgroundLabel ?? "");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [timeZone, setTimeZone] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, []);

  const onDone = useCallback(
    (data: unknown) => {
      const id = (data as { id?: string } | undefined)?.id;
      if (id) router.push(`/admin/products/${id}`);
      else router.refresh();
    },
    [router]
  );
  useFormResult(state, onDone);

  const isPreset = BACKGROUND_PRESETS.some((preset) => preset.src === backgroundUrl);
  const options = useMemo(
    () => [
      ...BACKGROUND_PRESETS.map((preset) => ({ value: preset.src, label: preset.name })),
      ...(!isPreset && backgroundUrl ? [{ value: backgroundUrl, label: "Uploaded background" }] : []),
    ],
    [isPreset, backgroundUrl]
  );

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !editing) return;
    if (!PRODUCT_IMAGE_TYPES.includes(file.type)) {
      toast.error("Use a JPG, PNG or WebP image.");
      return;
    }
    if (file.size > PRODUCT_IMAGE_MAX_BYTES) {
      toast.error("Images must be 10 MB or smaller.");
      return;
    }
    setUploading(true);
    const path = `${productImagePathPrefix(props.productId)}drop-background-${crypto.randomUUID()}.${EXTENSIONS[file.type]}`;
    const { error } = await supabase.storage
      .from(PRODUCT_IMAGES_BUCKET)
      .upload(path, file, { contentType: file.type, upsert: false });
    setUploading(false);
    if (error) {
      toast.error(`Upload failed: ${error.message}`);
      return;
    }
    const { data } = supabase.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(path);
    setBackgroundUrl(data.publicUrl);
    if (!label) setLabel("Drop");
    toast.success("Background uploaded. Save the drop to use it.");
  };

  const backgroundError = fieldError(state, "backgroundUrl");

  return (
    <form action={formAction} className="grid gap-4 sm:grid-cols-2" noValidate data-testid="drop-form">
      {editing ? (
        <input type="hidden" name="productId" value={props.productId} />
      ) : (
        <>
          <input type="hidden" name="sourceId" value={props.sourceId} />
          <TextField
            label="Drop name"
            name="name"
            state={state}
            autoComplete="off"
            placeholder={`${props.sourceName} — Fuji Run`}
            onChange={(event) => {
              if (!slugTouched) setSlug(slugify(event.target.value));
            }}
          />
          <TextField
            label="Slug"
            name="slug"
            state={state}
            value={slug}
            autoComplete="off"
            hint="The drop gets its own page: /product/your-slug"
            onChange={(event) => {
              setSlugTouched(true);
              setSlug(event.target.value);
            }}
          />
        </>
      )}

      <input type="hidden" name="availableFrom" value={toIso(from)} />
      <input type="hidden" name="availableUntil" value={toIso(until)} />
      <TextField
        label="Starts"
        name="availableFromLocal"
        type="datetime-local"
        state={state}
        value={from}
        onChange={(event) => setFrom(event.target.value)}
        aria-invalid={fieldError(state, "availableFrom") ? true : undefined}
        hint={fieldError(state, "availableFrom") ?? (timeZone ? `Your time zone: ${timeZone}` : undefined)}
      />
      <TextField
        label="Ends"
        name="availableUntilLocal"
        type="datetime-local"
        state={state}
        value={until}
        onChange={(event) => setUntil(event.target.value)}
        aria-invalid={fieldError(state, "availableUntil") ? true : undefined}
        hint={fieldError(state, "availableUntil") ?? "Checkout closes at this time."}
      />
      <TextField
        label="Stock cap"
        name="stockCap"
        type="number"
        min={1}
        max={100000}
        state={state}
        defaultValue={drop?.stockCap ?? ""}
        hint="Optional. Units across all sizes and colors. Empty means unlimited."
      />
      <TextField
        label="Background label"
        name="backgroundLabel"
        state={state}
        value={label}
        onChange={(event) => setLabel(event.target.value)}
        hint="Shown to customers. Defaults to the preset name."
      />

      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <label htmlFor="drop-background" className={labelClass}>
          Locked background
        </label>
        <div className="flex flex-wrap items-center gap-4">
          <span className="relative block h-24 w-24 shrink-0 overflow-hidden border border-border bg-void">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={backgroundUrl} alt="" className="h-full w-full object-cover" />
          </span>
          <div className="flex min-w-[220px] flex-1 flex-col gap-2">
            <select
              id="drop-background"
              name="backgroundUrl"
              value={backgroundUrl}
              onChange={(event) => setBackgroundUrl(event.target.value)}
              aria-invalid={backgroundError ? true : undefined}
              className={inputClass}
            >
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {editing ? (
              <div>
                <button
                  type="button"
                  className={buttonClass.ghost}
                  disabled={uploading}
                  onClick={() => fileInput.current?.click()}
                >
                  {uploading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  ) : (
                    <ImagePlus className="h-3.5 w-3.5" aria-hidden />
                  )}
                  Upload background
                </button>
                <input
                  ref={fileInput}
                  type="file"
                  accept={PRODUCT_IMAGE_TYPES.join(",")}
                  className="hidden"
                  onChange={upload}
                />
              </div>
            ) : (
              <p className="font-body text-xs text-muted">
                Pick a preset now. You can upload a custom background after the drop is created.
              </p>
            )}
            {backgroundError && (
              <p className="font-body text-xs text-redline">{backgroundError}</p>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-4 sm:col-span-2">
        <SubmitButton>{editing ? "Save drop" : "Create drop"}</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
