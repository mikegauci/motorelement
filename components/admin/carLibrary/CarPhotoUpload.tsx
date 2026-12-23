"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase/client";
import { CAR_PHOTO_EXTENSIONS, CAR_PHOTO_MAX_BYTES } from "@/lib/carLibrary/options";
import {
  addCarPhotoAction,
  createCarUploadAction,
} from "@/app/(admin)/admin/car-library/actions";
import { buttonClass } from "@/components/admin/ui/classes";

async function uploadPhoto(file: File) {
  const extension = CAR_PHOTO_EXTENSIONS[file.type];
  if (!extension) throw new Error("Use a JPG, PNG or WebP image.");
  if (file.size > CAR_PHOTO_MAX_BYTES) throw new Error("Images must be 20 MB or smaller.");
  const target = await createCarUploadAction({ extension });
  if (!target.ok) throw new Error(target.error);
  const { error } = await supabase.storage
    .from(target.data.bucket)
    .uploadToSignedUrl(target.data.path, target.data.token, file, { contentType: file.type });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  const added = await addCarPhotoAction({ uploadPath: target.data.path, filename: file.name });
  if (!added.ok) throw new Error(added.error);
}

export function CarPhotoUpload() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    let added = 0;
    for (const [index, file] of files.entries()) {
      setProgress({ done: index + 1, total: files.length });
      try {
        await uploadPhoto(file);
        added += 1;
      } catch (error) {
        toast.error(`${file.name}: ${error instanceof Error ? error.message : "Upload failed"}`);
      }
    }
    setProgress(null);
    if (added > 0) {
      toast.success(added === 1 ? "Photo added" : `${added} photos added`);
      router.refresh();
    }
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept={Object.keys(CAR_PHOTO_EXTENSIONS).join(",")}
        onChange={upload}
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose car photos"
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={progress !== null}
        className={buttonClass.primary}
      >
        {progress ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <ImagePlus className="h-4 w-4" aria-hidden />
        )}
        {progress ? `Uploading ${progress.done} of ${progress.total}` : "Upload photos"}
      </button>
    </>
  );
}
