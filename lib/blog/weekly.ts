import { z } from "zod";
import {
  addCovers,
  article,
  figuresWanted,
  products,
  showcaseSources,
  slugSchema,
  type Article,
  type CoverOption,
  type Figure,
  type Showcase,
} from "./model";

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

const tracks = [
  [
    "Formula 1 driver stories",
    "NASCAR paint schemes",
    "IndyCar traditions",
    "rally drivers and co-drivers",
    "endurance racing",
  ],
  [
    "JDM culture",
    "American muscle cars in films",
    "cars in TV shows",
    "iconic Japanese sports cars",
    "American car culture",
  ],
  [
    "off-road and overlanding builds",
    "photography at a car meet",
    "restoration details worth photographing",
    "truck and 4x4 culture",
  ],
  [
    "seasonal car gifts",
    "garage wall art",
    "personalised car apparel",
    "gifts based on a first car or road trip",
  ],
];

type PriorStory = {
  slug: string;
  title: string;
  weekly_slot: string | null;
};
type GeneratedRow = ReturnType<typeof weeklyDrafts>[number];

const productKeys = Object.keys(products) as Article["product"][];

const weekIndex = (week: string) =>
  Math.floor((Date.parse(week) - Date.parse("2026-12-28")) / 604800000);

export function slotTurn(slot: string) {
  const [week, position] = slot.split("/");
  return Math.max(0, weekIndex(week) * 4 + Number(position) - 1);
}

function planWeek(existing: PriorStory[], date = new Date()) {
  const week = weekOf(date);
  const index = weekIndex(week);
  const recent = existing
    .slice(0, 40)
    .map((p) => p.slug)
    .join(", ");
  return tracks.flatMap((track, i) => {
    const slot = week + "/" + (i + 1);
    if (existing.some((p) => p.weekly_slot === slot)) return [];
    const subject =
      track[((index % track.length) + track.length) % track.length];
    const topic = `Editorial week beginning ${week}. Choose one specific fresh reader question about ${subject}. Research a real example with reliable primary sources. Consider events or gift occasions 4 to 8 weeks ahead when relevant. Avoid these previous topics (URL slugs only): ${recent}. Never reuse their titles or questions. Feature the product with the key ${productKeys[slotTurn(slot) % productKeys.length]} and choose a relevant Motor Element image.`;
    return [{ slot, topic }];
  });
}

export function slugFor(title: string) {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 100)
    .replace(/^-|-$/g, "");
}

export async function fillWeek(
  existing: PriorStory[],
  date: Date,
  actions: {
    claim: (slot: string) => Promise<boolean>;
    research: (
      topic: string,
      costRef: string,
    ) => Promise<z.infer<typeof article>>;
    save: (row: GeneratedRow, costRef: string) => Promise<void>;
  },
) {
  const seen = new Set(existing.map((p) => p.slug));
  const titles = new Set(existing.map((p) => p.title.trim().toLowerCase()));
  const tasks = planWeek(existing, date);
  const outcomes = await Promise.allSettled(
    tasks.map(async ({ slot, topic }) => {
      if (!(await actions.claim(slot)))
        throw new Error("Slot is already in progress");
      const costRef = crypto.randomUUID();
      const content = article.parse(await actions.research(topic, costRef));
      const slug = slugSchema.parse(
        slugFor(content.title),
      );
      if (
        !content.sources.length ||
        content.studio ||
        seen.has(slug) ||
        titles.has(content.title.toLowerCase())
      )
        throw new Error("Missing sources or duplicate article");
      seen.add(slug);
      titles.add(content.title.toLowerCase());
      await actions.save(
        { slug, content, weekly_slot: slot, publish_at: null },
        costRef,
      );
    }),
  );
  const failed = tasks
    .filter((_, i) => outcomes[i].status === "rejected")
    .map((t) => t.slot);
  return {
    created: tasks.length - failed.length,
    existing: 4 - tasks.length,
    failed,
  };
}

export const WEEKLY_COVERS = 2;

export type CoverRow = {
  slug: string;
  weekly_slot: string | null;
  publish_at: string | null;
  updated_at: string;
  cost_ref: string;
  content: Article;
};

type ImageActions = {
  claim: (key: string) => Promise<boolean>;
  save: (row: CoverRow, content: Article) => Promise<void>;
};

async function fillImages(
  due: CoverRow[],
  actions: ImageActions,
  create: (row: CoverRow) => Promise<{ content: Article; incomplete?: boolean }>,
  key = (row: CoverRow) => row.weekly_slot!,
) {
  const outcomes = await Promise.allSettled(
    due.map(async (row) => {
      if (!(await actions.claim(key(row))))
        throw new Error("Images are already in progress");
      const { content, incomplete } = await create(row);
      await actions.save(row, content);
      if (incomplete) throw new Error("Some images are missing");
    }),
  );
  return due
    .filter((_, i) => outcomes[i].status === "rejected")
    .map((row) => row.weekly_slot!);
}

function needsCovers(row: CoverRow, date = new Date()) {
  return Boolean(
    row.weekly_slot?.startsWith(weekOf(date) + "/") &&
    !row.publish_at &&
    !row.content.studio &&
    (row.content.options?.length ?? 0) < WEEKLY_COVERS,
  );
}

export async function fillCovers(
  rows: CoverRow[],
  date: Date,
  actions: ImageActions & {
    create: (
      content: Article,
      count: number,
      costRef: string,
    ) => Promise<CoverOption[]>;
  },
) {
  const due = rows.filter((row) => needsCovers(row, date));
  return fillImages(due, actions, async ({ content, cost_ref }) => {
    const existing = content.options?.length ?? 0;
    const missing = WEEKLY_COVERS - existing;
    const covers = await actions.create(content, missing, cost_ref);
    return {
      content: addCovers(content, covers, existing === 0),
      incomplete: covers.length < missing,
    };
  });
}

function needsFigures(row: CoverRow, date = new Date()) {
  return Boolean(
    row.weekly_slot?.startsWith(weekOf(date) + "/") &&
    !row.publish_at &&
    !row.content.figures,
  );
}

export async function fillFigures(
  rows: CoverRow[],
  date: Date,
  actions: ImageActions & {
    create: (
      content: Article,
      count: number,
      costRef: string,
    ) => Promise<Figure[]>;
  },
) {
  const due = rows.filter((row) => needsFigures(row, date));
  return fillImages(due, actions, async ({ content, cost_ref }) => {
    const wanted = figuresWanted(content.body);
    const figures = await actions.create(content, wanted, cost_ref);
    return {
      content: { ...content, figures },
      incomplete: figures.length < wanted,
    };
  });
}

function needsShowcase(row: CoverRow, date = new Date()) {
  const { showcase, image, figures } = row.content;
  return Boolean(
    row.weekly_slot?.startsWith(weekOf(date) + "/") &&
    !row.publish_at &&
    (showcase === undefined
      ? image || figures?.length
      : showcase && !showcase.mockup),
  );
}

export async function fillShowcases(
  rows: CoverRow[],
  date: Date,
  actions: ImageActions & {
    draw: (
      content: Article,
      turn: number,
      costRef: string,
    ) => Promise<Showcase | null>;
    finish: (current: Showcase, costRef: string) => Promise<Showcase>;
  },
) {
  const due = rows.filter((row) => needsShowcase(row, date));
  return fillImages(
    due,
    actions,
    async ({ content, cost_ref, weekly_slot }) => {
      const showcase = content.showcase
        ? await actions.finish(content.showcase, cost_ref)
        : showcaseSources(content).length
          ? await actions.draw(content, slotTurn(weekly_slot!), cost_ref)
          : null;
      return { content: { ...content, showcase } };
    },
    (row) => row.weekly_slot + (row.content.showcase ? "/mockup" : "/artwork"),
  );
}
