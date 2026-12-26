"use client";

import { useId, useRef, useState, type ChangeEvent } from "react";
import Image from "next/image";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  copyCarLibraryPhotoAction,
  createCarPageUploadAction,
  saveCarPageUploadAction,
} from "@/app/(admin)/admin/cars/actions";
import { CarLibraryPicker } from "@/components/admin/carLibrary/CarLibraryPicker";
import { buttonClass, inputClass, labelClass } from "@/components/admin/ui/classes";
import { CAR_PHOTO_EXTENSIONS, CAR_PHOTO_MAX_BYTES } from "@/lib/carLibrary/options";
import { staffCarImageUrl, type CarImage } from "@/lib/cars/model";
import { supabase } from "@/lib/supabase/client";

async function uploadImage(file: File, cutout: boolean) {
  const extension = CAR_PHOTO_EXTENSIONS[file.type];
  if (!extension) throw new Error("Use a JPG, PNG or WebP image.");
  if (file.size > CAR_PHOTO_MAX_BYTES) throw new Error("Images must be 20 MB or smaller.");
  const target = await createCarPageUploadAction({ extension });
  if (!target.ok) throw new Error(target.error);
  const { error } = await supabase.storage
    .from(target.data.bucket)
    .uploadToSignedUrl(target.data.path, target.data.token, file, { contentType: file.type });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  const saved = await saveCarPageUploadAction({ uploadPath: target.data.path, cutout });
  if (!saved.ok) throw new Error(saved.error);
  return saved.data;
}

async function copyLibraryPhoto(photoId: string) {
  const copied = await copyCarLibraryPhotoAction({ photoId });
  if (!copied.ok) throw new Error(copied.error);
  return copied.data;
}

export function CarImageField({
  label,
  hint,
  image,
  cutout = false,
  onChange,
}: {
  label: string;
  hint: string;
  image?: CarImage;
  cutout?: boolean;
  onChange: (image: CarImage | undefined) => void;
}) {
  const altId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [choosing, setChoosing] = useState(false);

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      onChange({ ...(await uploadImage(file, cutout)), alt: "" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-col gap-3 border border-border bg-obsidian p-4">
      <div>
        <p className={labelClass}>{label}</p>
        <p className="mt-1 font-body text-xs text-muted">{hint}</p>
      </div>
      <div className={`relative aspect-[4/3] ${cutout && image ? "bg-white" : "bg-carbon"}`}>
        {image ? (
          <Image
            src={staffCarImageUrl({ slug: "" }, image.src)}
            alt={image.alt}
            fill
            sizes="400px"
            unoptimized
            className="object-contain"
          />
        ) : (
          <p className="flex h-full items-center justify-center font-body text-sm text-muted">No image yet</p>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept={Object.keys(CAR_PHOTO_EXTENSIONS).join(",")}
        onChange={upload}
        className="sr-only"
        tabIndex={-1}
        aria-label={`Upload ${label.toLowerCase()}`}
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={uploading} onClick={() => input.current?.click()} className={buttonClass.ghost}>
          {uploading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
          {uploading ? "Uploading" : "Upload"}
        </button>
        {!cutout && (
          <button type="button" disabled={uploading} onClick={() => setChoosing(true)} className={buttonClass.ghost}>
            Car library
          </button>
        )}
        {image && (
          <button type="button" disabled={uploading} onClick={() => onChange(undefined)} className={buttonClass.ghost}>
            Remove
          </button>
        )}
      </div>
      {image && !cutout && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={altId} className={labelClass}>
            Description
          </label>
          <input
            id={altId}
            value={image.alt}
            maxLength={200}
            onChange={(event) => onChange({ ...image, alt: event.target.value })}
            placeholder="What the picture shows"
            className={inputClass}
          />
        </div>
      )}
      {!cutout && (
        <CarLibraryPicker
          open={choosing}
          onClose={() => setChoosing(false)}
          onPick={async (photo) => onChange({ ...(await copyLibraryPhoto(photo.id)), alt: "" })}
        />
      )}
    </div>
  );
}
