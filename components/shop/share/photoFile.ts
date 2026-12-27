"use client";

import { useEffect, useState } from "react";
import { canvasToBlob, loadImageElement } from "@/components/shop/customizer/helpers";

const WIDTH = 1080;
const HEIGHT = 1350;
const PHOTO_NAME = "motor-element-photo.jpg";

async function framedPhoto(photo: string, color: string) {
  const image = await loadImageElement(photo);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not draw the photo");
  context.fillStyle = color;
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.imageSmoothingQuality = "high";
  const scale = Math.min(WIDTH / image.naturalWidth, HEIGHT / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  context.drawImage(image, (WIDTH - width) / 2, (HEIGHT - height) / 2, width, height);
  return new File([await canvasToBlob(canvas, "image/jpeg", 0.9)], PHOTO_NAME, { type: "image/jpeg" });
}

type FramedPhoto = { photo: string; color: string; picture: { file: File; url: string } | null };

export function useFramedPhoto(photo: string | null, color: string | null) {
  const [result, setResult] = useState<FramedPhoto | null>(null);

  useEffect(() => {
    if (!photo || !color) return;
    let current = true;
    let url: string | null = null;
    framedPhoto(photo, color).then(
      (file) => {
        if (!current) return;
        url = URL.createObjectURL(file);
        setResult({ photo, color, picture: { file, url } });
      },
      () => current && setResult({ photo, color, picture: null })
    );
    return () => {
      current = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [photo, color]);

  const latest = result && result.photo === photo && result.color === color ? result : null;
  return { picture: latest?.picture ?? null, failed: !!latest && !latest.picture };
}
