import type { IllustrationMode, SecondCarStatus } from "@/components/shop/customizer/CustomizerContext";

export const PRODUCT_STEPS = [
  { id: "step-options", label: "Colour & size" },
  { id: "step-car", label: "Your car" },
  { id: "step-illustration", label: "Illustration" },
  { id: "step-style", label: "Style" },
] as const;

export const CAR_PHOTO_INPUT_ID = "car-photo-input";

export const MOCKUP_ANCHOR_ID = "product-mockup";

export const READY_STEP = PRODUCT_STEPS.length;

interface ProductStepInput {
  hasVariant: boolean;
  hasPhoto: boolean;
  illustrationMode: IllustrationMode;
  hasArtwork: boolean;
  generationRunning: boolean;
  secondCarStatus: SecondCarStatus;
}

interface ProductStepStatus {
  done: boolean[];
  current: number;
  missingLabel: string | null;
  missingTarget: string | null;
}

export function productStepStatus(input: ProductStepInput): ProductStepStatus {
  const illustrationDone =
    input.illustrationMode === "designer" ||
    (input.illustrationMode === "ai" && input.hasArtwork && !input.generationRunning);
  const secondCarPending = input.secondCarStatus === "needed" || input.secondCarStatus === "running";
  const done = [
    input.hasVariant,
    input.hasPhoto,
    illustrationDone,
    illustrationDone && !secondCarPending,
  ];
  const firstOpen = done.findIndex((value) => !value);
  const current = firstOpen === -1 ? READY_STEP : firstOpen;

  let missingLabel: string | null = null;
  if (current === 0) missingLabel = "Choose a colour & size";
  else if (current === 1) missingLabel = "Upload a photo to continue";
  else if (current === 2) {
    missingLabel = input.generationRunning
      ? "Creating your illustration…"
      : input.illustrationMode === "ai"
        ? "Create your illustration to continue"
        : "Choose Instant or designer to continue";
  } else if (current === 3) {
    missingLabel =
      input.secondCarStatus === "running" ? "Creating your second illustration…" : "Add your second photo";
  }

  return {
    done,
    current,
    missingLabel,
    missingTarget: current < READY_STEP ? PRODUCT_STEPS[current].id : null,
  };
}

export function scrollToStep(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
  el.classList.add("ring-1", "ring-ignition");
  window.setTimeout(() => el.classList.remove("ring-1", "ring-ignition"), 1600);
}
