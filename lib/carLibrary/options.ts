export const CAR_PHOTO_ANGLES = [
  { value: "front", label: "Front" },
  { value: "front_three_quarter", label: "Front three-quarter" },
  { value: "side", label: "Side" },
  { value: "rear_three_quarter", label: "Rear three-quarter" },
  { value: "rear", label: "Rear" },
  { value: "detail", label: "Detail" },
] as const;

export const CAR_PHOTO_FLAGS = [
  { value: "watermark", label: "Watermarked" },
  { value: "clean", label: "No watermark" },
] as const;

export type CarPhotoAngle = (typeof CAR_PHOTO_ANGLES)[number]["value"];

export const CAR_PHOTO_EXTENSIONS: Record<string, "jpg" | "png" | "webp"> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const CAR_PHOTO_MAX_BYTES = 20 * 1024 * 1024;

export interface CarPhoto {
  id: string;
  title: string;
  make: string | null;
  model: string | null;
  year: string | null;
  color: string | null;
  angle: CarPhotoAngle | null;
  hasWatermark: boolean;
  notes: string | null;
  width: number;
  height: number;
  bytes: number;
  thumbUrl: string | null;
  viewUrl: string | null;
  downloadUrl: string | null;
}
