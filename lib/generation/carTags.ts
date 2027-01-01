import { reserve } from '@/lib/api/budget'
import { fal } from "@fal-ai/client";
import { buildPublicUrl, requireServiceClient } from "@/lib/supabase/storage";
import { recordGenerationJob } from "@/lib/generation/jobs";
import { parseCarTags, type CarTags } from "@/lib/shop/recommendations";

const CAR_TAGS_ENDPOINT = "openrouter/router/vision";
const CAR_TAGS_MODEL = "google/gemini-3.1-flash-lite";
const CAR_TAGS_TIMEOUT_MS = 25_000;

const SYSTEM_PROMPT = `You classify a single car in an illustration for a car-apparel shop.
Reply with ONLY a JSON object, no prose, no code fences:
{"make":"<brand>","origin":"jdm|euro|us|other","era":"classic|retro|modern","body":"sports|sedan|offroad|truck|suv|other","body_color":"<plain colour name>","body_color_hex":"#rrggbb","level_direction":"clockwise|counterclockwise|none","level_degrees":<0-45>,"level_confidence":"high|low"}
- make: the car's brand in lowercase, e.g. "honda", "bmw", "mercedes", "alfa romeo". Judge by the body shape first, then any badge. Use "honda" for the NSX, Integra and other cars sold as both Honda and Acura, unless an Acura badge is visible. Use "unknown" if you are not sure.
- origin: jdm = Japanese makes (Nissan, Toyota, Honda, Mazda, Subaru, Mitsubishi, Lexus, Acura, Infiniti); euro = European makes (BMW, Mercedes, Audi, VW, Porsche, Ferrari, Lamborghini, Alfa Romeo, Renault, Peugeot, Volvo, Mini, Aston Martin, McLaren); us = American makes (Ford, Chevrolet, Dodge, Plymouth, Pontiac, Cadillac, Jeep, Tesla); other = anything else or unsure.
- era: when this generation of the model was built. classic = before 1980; retro = 1980 to 1999; modern = 2000 or later.
- body: offroad = vehicles built for off-road use (Jeep Wrangler, Ford Bronco, Toyota Land Cruiser, Mercedes G-Class, Land Rover Defender, Suzuki Jimny, Ford Raptor, lifted 4x4s); sports = coupes, hatchbacks, roadsters, muscle cars, supercars; sedan = four-door saloons and estates/wagons; truck = pickups not built for off-road; suv = road SUVs and crossovers; other = vans, kei cars, anything else.
- body_color: main paint colour of the body, e.g. "black", "white", "red", "midnight purple".
- body_color_hex: the dominant body paint colour as a hex code.
- level_direction: the photo behind the drawing may have been taken with a tilted camera, so the whole car leans. Say which way the picture must be turned so the car stands as if on flat ground seen by an upright camera. Judge the lean from things that are upright or level on the real car: the centre line of its front or rear, the pair of headlights or tail lights, the number plate, the windscreen and the upright axis of the wheels. In a three-quarter view or a view from above, the line along the wheels, sills and roof slopes because of perspective. That alone is not a lean. Use "none" when the car already stands level.
- level_degrees: how many degrees to turn it, as a whole number. 0 when level_direction is "none".
- level_confidence: "high" only if the lean, or its absence, is clear. Otherwise "low".`;

function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Car tagging timed out")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

async function classifyCarImage(imageUrl: string, admin: boolean): Promise<CarTags | null> {
  let requestId: string | undefined;
  try {
    if (await reserve('ai')) return null
    const result = await withTimeout(
      fal.subscribe(CAR_TAGS_ENDPOINT, {
        input: {
          model: CAR_TAGS_MODEL,
          system_prompt: SYSTEM_PROMPT,
          prompt: "Classify the car in this image.",
          image_urls: [imageUrl],
          temperature: 0,
          max_tokens: 260,
        },
        onEnqueue: (id) => {
          requestId = id;
        },
      }),
      CAR_TAGS_TIMEOUT_MS
    );
    requestId = result.requestId ?? requestId;
    const data = result.data as { output?: string; usage?: { cost?: number } };
    const tags = parseCarTags(extractJson(String(data?.output ?? "")));
    const cost = Number(data?.usage?.cost);
    await recordGenerationJob({
      requestId,
      endpointId: CAR_TAGS_ENDPOINT,
      kind: "car_tags",
      admin,
      costUsd: Number.isFinite(cost) && cost >= 0 ? cost : undefined,
      status: tags ? "completed" : "failed",
    });
    if (!tags) console.error("[car-tags] unparseable output:", String(data?.output ?? "").slice(0, 200));
    return tags;
  } catch (error) {
    const body = (error as { body?: unknown })?.body;
    console.error(
      "[car-tags] failed:",
      error instanceof Error ? error.message : error,
      body ? JSON.stringify(body).slice(0, 500) : ""
    );
    await recordGenerationJob({
      requestId,
      endpointId: CAR_TAGS_ENDPOINT,
      kind: "car_tags",
      admin,
      costUsd: 0,
      status: "failed",
    });
    return null;
  }
}

type CarTagsLookup =
  | { found: false }
  | { found: true; tags: CarTags | null };

export async function tagGeneratedCar(id: string, admin: boolean): Promise<CarTagsLookup> {
  const supabase = requireServiceClient();
  const { data: claimed, error: claimError } = await supabase
    .from("generated_car_images")
    .update({ tagged_at: new Date().toISOString() })
    .eq("id", id)
    .is("tagged_at", null)
    .select("storage_path")
    .maybeSingle();
  if (claimError) throw new Error(claimError.message);

  if (!claimed) {
    const { data: existing, error } = await supabase
      .from("generated_car_images")
      .select("tags")
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!existing) return { found: false };
    return { found: true, tags: parseCarTags(existing.tags) };
  }

  const tags = await classifyCarImage(buildPublicUrl("car-images", claimed.storage_path), admin);
  if (tags) {
    const { error } = await supabase
      .from("generated_car_images")
      .update({ tags })
      .eq("id", id);
    if (error) console.error("[car-tags] save failed:", error.message);
  }
  return { found: true, tags };
}
