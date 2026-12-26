import { z } from "zod";
import { article, slugSchema } from "./model";

// Anchor each batch to Monday in Malta, including around DST and year boundaries.
export function weekOf(date = new Date()) {
  const local = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Malta",
  }).format(date);
  const day = new Date(local + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

const batch = z
  .array(z.object({ slug: slugSchema, content: article }))
  .length(4);

export function weeklyDrafts(input: unknown, date = new Date()) {
  const rows = batch.parse(input);
  if (
    new Set(rows.map((r) => r.slug)).size !== 4 ||
    new Set(rows.map((r) => r.content.title.toLowerCase())).size !== 4
  )
    throw new Error("Provide four different stories.");
  const week = weekOf(date);
  return rows.map(({ slug, content }, i) => {
    if (!content.sources.length || content.studio)
      throw new Error(
        "Each story needs a verified source and a catalogue image.",
      );
    return {
      slug,
      content,
      weekly_slot: week + "/" + (i + 1),
      publish_at: null,
    };
  });
}
