"use client";

import { useState } from "react";
import type { CarPhoto } from "@/lib/carLibrary/options";
import { readFileAsDataUrl } from "@/components/shop/customizer/helpers";
import styles from "@/components/shop/customizer/styles";
import { CarLibraryPicker } from "./CarLibraryPicker";

async function photoDataUrl({ viewUrl, title }: CarPhoto) {
  const response = viewUrl ? await fetch(viewUrl) : null;
  if (!response?.ok) throw new Error("That photo could not be loaded. Search again and retry.");
  const blob = await response.blob();
  const file = new File([blob], title, { type: blob.type });
  return new Promise<string>((resolve) => readFileAsDataUrl(file, resolve));
}

export default function StudioLibraryButton({
  disabled,
  onLoadImageUrl,
}: {
  disabled: boolean;
  onLoadImageUrl: (url: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={styles.btnSecondaryChoice} disabled={disabled} onClick={() => setOpen(true)}>
        Choose from car library
      </button>
      <CarLibraryPicker
        open={open}
        onClose={() => setOpen(false)}
        onPick={async (photo) => onLoadImageUrl(await photoDataUrl(photo))}
      />
    </>
  );
}
