import { z } from "zod";
import { recordGenerationJob } from "@/lib/generation/jobs";
import type { GenerationKind } from "@/lib/generation/labels";

const PER_TOKEN = 1 / 1_000_000;
const LONG_INPUT_TOKENS = 272_000;
const TEXT_PRICE = { input: 1, cached: 0.05, output: 5 };
const LONG_TEXT_PRICE = { input: 2, cached: 0.1, output: 7.5 };
const IMAGE_PRICE = { text: 5, image: 8, output: 30 };
const SEARCH_USD = 0.01;

const count = z.number().nonnegative().catch(0);
const textResult = z.object({
  usage: z.object({
    input_tokens: count,
    input_tokens_details: z
      .object({ cached_tokens: count })
      .catch({ cached_tokens: 0 }),
    output_tokens: count,
  }),
  output: z.array(z.object({ type: z.string() })).catch([]),
});
const imageResult = z.object({
  usage: z.object({
    input_tokens: count,
    input_tokens_details: z
      .object({ image_tokens: count, text_tokens: count })
      .optional()
      .catch(undefined),
    output_tokens: count,
  }),
});

export function textCost(result: unknown) {
  const { usage, output } = textResult.parse(result);
  const price =
    usage.input_tokens > LONG_INPUT_TOKENS ? LONG_TEXT_PRICE : TEXT_PRICE;
  const cached = Math.min(
    usage.input_tokens_details.cached_tokens,
    usage.input_tokens,
  );
  const searches = output.filter((o) => o.type === "web_search_call").length;
  return (
    ((usage.input_tokens - cached) * price.input +
      cached * price.cached +
      usage.output_tokens * price.output) *
      PER_TOKEN +
    searches * SEARCH_USD
  );
}

export function imageCost(result: unknown) {
  const { usage } = imageResult.parse(result);
  const input = usage.input_tokens_details ?? {
    image_tokens: usage.input_tokens,
    text_tokens: 0,
  };
  return (
    (input.text_tokens * IMAGE_PRICE.text +
      input.image_tokens * IMAGE_PRICE.image +
      usage.output_tokens * IMAGE_PRICE.output) *
    PER_TOKEN
  );
}

export async function recordOpenAiCost(
  kind: GenerationKind,
  model: string,
  result: unknown,
) {
  let costUsd = 0;
  try {
    costUsd = (/image|mockup/.test(kind) ? imageCost : textCost)(result);
  } catch {
    console.error("[blog-costs] No usage returned by " + model);
  }
  await recordGenerationJob({
    requestId: "openai-" + crypto.randomUUID(),
    endpointId: model,
    kind,
    admin: true,
    costUsd,
    status: "completed",
    provider: "openai",
  });
}
