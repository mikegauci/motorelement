"use client";

import { useRef, useState, type ChangeEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ImagePlus, Loader2, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase/client";
import {
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_TYPES,
  PRODUCT_IMAGES_BUCKET,
  productImagePathPrefix,
} from "@/lib/products/images";
import {
  addProductImageAction,
  deleteProductImageAction,
  reorderProductImagesAction,
  setProductThumbnailAction,
} from "@/app/(admin)/admin/products/actions";
import type { ProductImage } from "@/types/product";
import { ConfirmDialog } from "@/components/admin/ui/ConfirmDialog";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { buttonClass, inputClass, labelClass } from "@/components/admin/ui/classes";

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function ProductImagesEditor({
  productId,
  images,
  thumbnailUrl,
}: {
  productId: string;
  images: ProductImage[];
  thumbnailUrl: string | null;
}) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [alt, setAlt] = useState("");
  const [uploading, setUploading] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ProductImage | null>(null);
  const refresh = () => router.refresh();

  const addImage = useAdminAction(addProductImageAction, { onSuccess: refresh });
  const removeImage = useAdminAction(deleteProductImageAction, {
    onSuccess: () => {
      setPendingDelete(null);
      refresh();
    },
  });
  const reorder = useAdminAction(reorderProductImagesAction, { onSuccess: refresh });
  const thumbnail = useAdminAction(setProductThumbnailAction, { onSuccess: refresh });
  const busy =
    uploading || addImage.pending || removeImage.pending || reorder.pending || thumbnail.pending;

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!PRODUCT_IMAGE_TYPES.includes(file.type)) {
      toast.error("Use a JPG, PNG or WebP image.");
      return;
    }
    if (file.size > PRODUCT_IMAGE_MAX_BYTES) {
      toast.error("Images must be 10 MB or smaller.");
      return;
    }
    setUploading(true);
    const storagePath = `${productImagePathPrefix(productId)}${crypto.randomUUID()}.${EXTENSIONS[file.type]}`;
    const { error } = await supabase.storage
      .from(PRODUCT_IMAGES_BUCKET)
      .upload(storagePath, file, { contentType: file.type, upsert: false });
    setUploading(false);
    if (error) {
      toast.error(`Upload failed: ${error.message}`);
      return;
    }
    const result = await addImage.run({ productId, storagePath, alt });
    if (result.ok) setAlt("");
  };

  const move = (index: number, offset: number) => {
    const ids = images.map((image) => image.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + offset, 0, moved);
    reorder.run({ productId, orderedIds: ids });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-1.5 sm:max-w-sm">
          <span className={labelClass}>Alt text for the next upload</span>
          <input
            value={alt}
            onChange={(event) => setAlt(event.target.value)}
            maxLength={200}
            placeholder="e.g. Custom E30 tee, lifestyle shot"
            className={inputClass}
          />
        </label>
        <input
          ref={fileInput}
          type="file"
          accept={PRODUCT_IMAGE_TYPES.join(",")}
          onChange={upload}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
        />
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={busy}
          className={buttonClass.primary}
        >
          {uploading || addImage.pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <ImagePlus className="h-4 w-4" aria-hidden />
          )}
          Upload image
        </button>
      </div>

      {images.length === 0 ? (
        <div className="border border-dashed border-border px-6 py-12 text-center font-body text-sm text-muted">
          No gallery images. The product page shows the customizer mockup only.
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {images.map((image, index) => (
            <li key={image.id} className="flex flex-col border border-border bg-carbon/40">
              <div className="relative aspect-square bg-carbon">
                <Image
                  src={image.url}
                  alt={image.alt}
                  fill
                  sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
                  className="object-cover"
                />
                <span className="absolute left-2 top-2 flex gap-1">
                  <StatusBadge>#{index + 1}</StatusBadge>
                  {thumbnailUrl === image.url && (
                    <StatusBadge tone="info">Thumbnail</StatusBadge>
                  )}
                </span>
              </div>
              <p className="truncate px-3 pt-2 font-body text-xs text-muted" title={image.alt}>
                {image.alt || "No alt text"}
              </p>
              <div className="flex flex-wrap gap-1.5 p-3">
                <button
                  type="button"
                  onClick={() => move(index, -1)}
                  disabled={busy || index === 0}
                  className={buttonClass.ghost}
                  aria-label="Move earlier"
                >
                  <ArrowUp className="h-3.5 w-3.5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => move(index, 1)}
                  disabled={busy || index === images.length - 1}
                  className={buttonClass.ghost}
                  aria-label="Move later"
                >
                  <ArrowDown className="h-3.5 w-3.5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={() => thumbnail.run({ productId, url: image.url })}
                  disabled={busy || thumbnailUrl === image.url}
                  className={buttonClass.ghost}
                >
                  <Star className="h-3.5 w-3.5" aria-hidden />
                  Thumbnail
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDelete(image)}
                  disabled={busy}
                  className={buttonClass.ghost}
                  aria-label="Delete image"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {thumbnailUrl && !images.some((image) => image.url === thumbnailUrl) && (
        <div className="flex flex-wrap items-center gap-4 border border-border p-3">
          <Image
            src={thumbnailUrl}
            alt=""
            width={64}
            height={64}
            className="h-16 w-16 object-cover"
          />
          <p className="flex-1 font-body text-xs text-muted">
            Current listing thumbnail (not in the gallery).
          </p>
        </div>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete image?"
        description="It is removed from the product page and from storage."
        confirmLabel="Delete"
        tone="danger"
        pending={removeImage.pending}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() =>
          pendingDelete && removeImage.run({ id: pendingDelete.id, productId })
        }
      />
    </div>
  );
}
