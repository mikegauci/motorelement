export const blogSteps = {
  article: { label: "Researching and writing the article", end: 20, ms: 90000 },
  cover: { label: "Creating the featured image", end: 45, ms: 120000 },
  figures: { label: "Finding images for the article", end: 65, ms: 120000 },
  artwork: { label: "Drawing the car artwork", end: 82, ms: 90000 },
  mockup: { label: "Making the product mockup", end: 100, ms: 90000 },
} as const;
export type BlogStep = keyof typeof blogSteps;
const order = Object.keys(blogSteps) as BlogStep[];

export const STALLED_MS = 330000;

export type BlogJob = {
  id: string;
  topic: string;
  slug: string | null;
  step: BlogStep | "done";
  status: "running" | "done" | "failed";
  problem: string | null;
  elapsed: number;
};

export function nextStep(step: BlogStep): BlogStep | "done" {
  return order[order.indexOf(step) + 1] ?? "done";
}

export function jobProgress({
  step,
  status,
  elapsed,
}: Pick<BlogJob, "step" | "status" | "elapsed">) {
  if (step === "done") return { percent: 100, label: "Ready to check" };
  const { label, end, ms } = blogSteps[step];
  const start = order.indexOf(step)
    ? blogSteps[order[order.indexOf(step) - 1]].end
    : 0;
  if (status === "failed") return { percent: start, label };
  const share = 0.95 * (1 - Math.exp((-1.6 * Math.max(0, elapsed)) / ms));
  return { percent: Math.floor(start + (end - start) * share), label };
}
