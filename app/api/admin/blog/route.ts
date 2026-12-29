import { readBodyWithLimit } from "@/lib/api/imageInput";
import { z } from "zod";
import sharp from "sharp";
import { audit, requireAdminApi } from "@/lib/auth/admin";
import { enforceRateLimits, isSameOriginRequest } from "@/lib/api/rateLimit";
import { requireServiceClient } from "@/lib/supabase/storage";
import {
  article,
  workingDraft,
  slugSchema,
  publicationTime,
  studioFile,
  photoCredit,
  publicFiles,
  showcase,
  showcaseDesign,
  canIllustrate,
  FIGURES_MAX,
  type Article,
} from "@/lib/blog/model";
import { providerProblem, research } from "@/lib/blog/generate";
import { createCovers, imageProblem } from "@/lib/blog/cover";
import { dismissJob, listJobs, resumeJob, startJob } from "@/lib/blog/jobs";
import { drawShowcase, finishShowcase } from "@/lib/blog/showcase";
import { changeFigure, createFigures, figureModes } from "@/lib/blog/figures";
import { withBlogCosts } from "@/lib/generation/jobs";
import { postCosts } from "@/lib/supabase/queries/aiCosts";
export const maxDuration = 300;
const error = (message: string, status = 400) =>
  Response.json({ error: message }, { status });
const key = z.object({ slug: slugSchema, version: z.string().nullable() });
const story = {
  title: z.string().trim().min(3).max(110),
  description: z.string().max(260),
  category: article.shape.category,
  body: z.string().max(30000),
};
const input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("generate"),
    topic: z.string().trim().min(3).max(500),
  }),
  z.object({
    action: z.literal("start-post"),
    topic: z.string().trim().min(3).max(500),
  }),
  z.object({ action: z.literal("resume-post"), id: z.uuid() }),
  z.object({ action: z.literal("dismiss-post"), id: z.uuid() }),
  z.object({
    action: z.literal("image"),
    ...story,
    note: z.string().trim().max(500),
    current: z
      .object({ file: studioFile, alt: z.string().max(200) })
      .nullable(),
  }),
  z.object({
    action: z.literal("figures"),
    ...story,
    count: z.number().int().min(1).max(FIGURES_MAX),
    mode: z.enum(figureModes),
    note: z.string().trim().max(500),
    section: z.number().int().min(0).max(100).optional(),
    shown: z.array(z.string().max(200)).max(40),
    usedSources: z.array(photoCredit.shape.sourceUrl).max(40),
  }),
  z.object({
    action: z.literal("figure-change"),
    ...story,
    note: z.string().trim().min(1).max(500),
    current: z.object({ file: studioFile, alt: z.string().max(200) }),
  }),
  z.object({
    action: z.literal("showcase-draw"),
    ...story,
    sources: z.array(showcase.shape.source).min(1).max(FIGURES_MAX + 1),
    product: article.shape.product,
    design: showcaseDesign.optional(),
  }),
  z.object({
    action: z.literal("showcase-mockup"),
    current: showcase,
    note: z.string().trim().max(500),
  }),
  key.extend({ action: z.literal("delete") }),
  key.extend({
    action: z.literal("draft"),
    content: workingDraft,
    scheduled: z.string(),
  }),
  key.extend({
    action: z.enum(["schedule", "publish"]),
    content: article,
    scheduled: z.string(),
  }),
]);

function imageError(e: unknown) {
  console.error("[blog] image", e instanceof Error ? e.message : "Unknown");
  const { message, status } = imageProblem(e);
  return error(message, status);
}

async function progress() {
  const jobs = await listJobs();
  const slugs = jobs.flatMap((job) => job.slug ?? []);
  const { data } = slugs.length
    ? await requireServiceClient()
        .from("blog_posts")
        .select("*")
        .in("slug", slugs)
    : { data: [] };
  return Response.json(
    { jobs, posts: data ?? [] },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function GET(request: Request) {
  const auth = await requireAdminApi();
  if (auth.response) return auth.response;
  const { searchParams } = new URL(request.url);
  if (searchParams.has("jobs"))
    return progress().catch(() => error("Unable to read progress.", 500));
  if (searchParams.has("costs")) {
    const ref = z.uuid().safeParse(searchParams.get("costs"));
    if (!ref.success) return error("Invalid post");
    return postCosts(ref.data).then(
      (costs) => Response.json({ costs }),
      () => error("Unable to read costs.", 500),
    );
  }
  const file = studioFile.safeParse(searchParams.get("file"));
  if (!file.success) return error("Invalid file");
  const { data } = await requireServiceClient()
    .storage.from("blog-studio")
    .download(file.data);
  return data
    ? new Response(data, {
        headers: {
          "Content-Type": "image/webp",
          "Cache-Control": "private, no-store",
        },
      })
    : error("Image missing", 404);
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return error("Invalid origin", 403);
  const auth = await requireAdminApi();
  if (auth.response) return auth.response;
  if (request.headers.get("content-type")?.startsWith("image/")) {
    const db = requireServiceClient();
    const bytes = await readBodyWithLimit(request, 4_000_000);
    if (!bytes)
      return error("Export a Studio image smaller than 4 MB.");
    const image = await sharp(bytes, {
      limitInputPixels: 40000000,
    })
      .rotate()
      .resize(1800, 1400, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 93 })
      .toBuffer()
      .catch(() => null);
    if (!image) return error("Use a valid PNG, JPEG or WebP export.");
    const file = crypto.randomUUID() + ".webp";
    const { error: failed } = await db.storage
      .from("blog-studio")
      .upload(file, image, { contentType: "image/webp" });
    return failed
      ? error("Studio upload failed.", 500)
      : Response.json({ file });
  }
  const body = await request.json().catch(() => null);
  const costRef =
    z.object({ costRef: z.uuid() }).safeParse(body).data?.costRef ?? null;
  const parsed = input.safeParse(body);
  if (!parsed.success)
    return error(
      "Check the article fields, slug and HTTPS source links. " +
        parsed.error.issues[0].path.join("."),
    );
  const task = parsed.data;
  if ("slug" in task) return savePost(task, auth.user.id, costRef);
  if (
    task.action === "start-post" ||
    task.action === "resume-post" ||
    task.action === "dismiss-post"
  )
    return manageJob(task, auth.user.id, new URL(request.url).origin);
  return generateContent(task, auth.user.id, costRef);
}

type Task = z.infer<typeof input>;
type PostTask = Extract<Task, { slug: string }>;
type JobTask = Extract<Task, { action: "start-post" | "resume-post" | "dismiss-post" }>;

async function manageJob(task: JobTask, userId: string, origin: string) {
  if (task.action === "start-post") {
    if (
      !process.env.OPENAI_API_KEY ||
      !process.env.FAL_API_KEY ||
      !process.env.CRON_SECRET
    )
      return error(
        "Set OPENAI_API_KEY, FAL_API_KEY and CRON_SECRET on the server to create posts.",
        503,
      );
    const limited = await enforceRateLimits([
      { key: "blog-post:" + userId, limit: 6, windowSec: 3600 },
    ]);
    if (limited) return limited;
    try {
      await startJob(task.topic, origin);
      await audit(userId, "blog.generate_post");
      return Response.json({ jobs: await listJobs() });
    } catch (e) {
      console.error("[blog-post]", e instanceof Error ? e.message : "Unknown");
      return error("The post could not be started. Please try again.", 500);
    }
  }
  if (task.action === "resume-post" || task.action === "dismiss-post") {
    try {
      const done =
        task.action === "resume-post"
          ? await resumeJob(task.id, origin)
          : await dismissJob(task.id);
      if (!done) return error("This post is still being created.", 409);
      return Response.json({ jobs: await listJobs() });
    } catch (e) {
      console.error("[blog-post]", e instanceof Error ? e.message : "Unknown");
      return error("The progress could not be changed. Please try again.", 500);
    }
  }
}

async function generateContent(
  task: Exclude<Task, PostTask | JobTask>,
  userId: string,
  costRef: string | null,
) {
  const db = requireServiceClient();
  if (task.action === "generate") {
    if (!process.env.OPENAI_API_KEY)
      return error("Set OPENAI_API_KEY on the server to enable research.", 503);
    const limited = await enforceRateLimits([
      { key: "blog:" + userId, limit: 12, windowSec: 3600 },
    ]);
    if (limited) return limited;
    try {
      const content = await withBlogCosts(costRef, () =>
        research(task.topic),
      );
      await audit(userId, "blog.generate");
      return Response.json({ content });
    } catch (e) {
      console.error(
        "[blog] research",
        e instanceof Error && e.message.startsWith("Research provider")
          ? e.message
          : "Incomplete response",
      );
      return error(
        (e instanceof Error && providerProblem(e.message)) ||
          "Research failed. Check the model, API access and sources, then try again.",
        502,
      );
    }
  }
  if (task.action === "image") {
    if (!process.env.OPENAI_API_KEY)
      return error("Set OPENAI_API_KEY on the server to create images.", 503);
    if (task.current && !task.note)
      return error("Describe what to change in the image.");
    const limited = await enforceRateLimits([
      { key: "blog-image:" + userId, limit: 30, windowSec: 3600 },
    ]);
    if (limited) return limited;
    const file = task.current
      ? await db.storage.from("blog-studio").download(task.current.file)
      : null;
    if (file && !file.data) return error("Image missing", 404);
    try {
      const current =
        file?.data && task.current
          ? {
              image: Buffer.from(await file.data.arrayBuffer()),
              alt: task.current.alt,
            }
          : undefined;
      const [cover] = await withBlogCosts(costRef, () =>
        createCovers({
          story: task,
          count: 1,
          note: task.note,
          current,
          deadline: Date.now() + 280000,
        }),
      );
      await audit(userId, "blog.image");
      return Response.json({ cover });
    } catch (e) {
      return imageError(e);
    }
  }
  if (task.action === "figures" || task.action === "figure-change") {
    if (!process.env.OPENAI_API_KEY)
      return error("Set OPENAI_API_KEY on the server to create images.", 503);
    const limited = await enforceRateLimits([
      { key: "blog-figures:" + userId, limit: 30, windowSec: 3600 },
    ]);
    if (limited) return limited;
    const deadline = Date.now() + 280000;
    try {
      if (task.action === "figures") {
        const figures = await withBlogCosts(costRef, () =>
          createFigures({ ...task, story: task, deadline }),
        );
        await audit(userId, "blog.figures");
        return Response.json({ figures });
      }
      const { data } = await db.storage
        .from("blog-studio")
        .download(task.current.file);
      if (!data) return error("Image missing", 404);
      const image = Buffer.from(await data.arrayBuffer());
      const version = await withBlogCosts(costRef, () =>
        changeFigure({
          story: task,
          note: task.note,
          current: { image, alt: task.current.alt },
          deadline,
        }),
      );
      await audit(userId, "blog.figures");
      return Response.json({ version });
    } catch (e) {
      return imageError(e);
    }
  }
  if (task.action === "showcase-draw" || task.action === "showcase-mockup") {
    if (!process.env.OPENAI_API_KEY || !process.env.FAL_API_KEY)
      return error(
        "Set OPENAI_API_KEY and FAL_API_KEY on the server to create artwork.",
        503,
      );
    const limited = await enforceRateLimits([
      { key: "blog-showcase:" + userId, limit: 30, windowSec: 3600 },
    ]);
    if (limited) return limited;
    const deadline = Date.now() + 280000;
    try {
      const result = await withBlogCosts(costRef, () =>
        task.action === "showcase-draw"
          ? drawShowcase({
              ...task,
              story: task,
              sources: task.sources.filter((s) => canIllustrate(s.credit)),
              turn: Math.floor(Math.random() * 30),
              deadline,
            })
          : finishShowcase({ ...task, deadline }),
      );
      if (!result)
        return error(
          "None of these pictures shows a whole car clearly. Choose or create another image first.",
          422,
        );
      await audit(userId, "blog.showcase");
      return Response.json({ showcase: result });
    } catch (e) {
      return imageError(e);
    }
  }
}

async function savePost(task: PostTask, userId: string, costRef: string | null) {
  const db = requireServiceClient();
  const { slug, version } = task;
  const { data: existing, error: readError } = await db
    .from("blog_posts")
    .select("publish_at,updated_at")
    .eq("slug", slug)
    .maybeSingle();
  if (readError) return error("Unable to read posts.", 500);
  const conflict = () =>
    error(
      "This slug is taken or the post changed. Reload before editing.",
      409,
    );
  if ((existing?.updated_at ?? null) !== version) return conflict();
  if (task.action === "delete") {
    if (!existing || existing.publish_at)
      return error("Move the post to drafts before deleting.");
    const { data, error: failed } = await db
      .from("blog_posts")
      .delete()
      .eq("slug", slug)
      .eq("updated_at", version)
      .is("publish_at", null)
      .select("slug")
      .maybeSingle();
    if (failed || !data) return conflict();
    await audit(userId, "blog.delete", slug);
    return Response.json({ ok: true });
  }
  let publish_at;
  try {
    publish_at = publicationTime(
      task.action,
      task.scheduled,
      existing?.publish_at ?? null,
    );
  } catch {
    return error("Choose a future date and time.");
  }
  for (const [file, message] of [
    [task.content.studio, "Please upload the Studio export again."],
    [task.content.image, "Please generate the featured image again."],
    ...publicFiles(task.content as Article).map(
      (file) =>
        [
          file,
          "An image in the article is missing. Please create it again.",
        ] as const,
    ),
  ] as const) {
    if (!file) continue;
    const { data } = await db.storage.from("blog-studio").exists(file);
    if (!data) return error(message);
  }
  const row = {
    slug,
    content: task.content,
    // An editor saving the draft takes ownership of the chosen image set.
    figures_pending: 0,
    publish_at,
    updated_at: new Date().toISOString(),
  };
  const query = existing
    ? db
        .from("blog_posts")
        .update(row)
        .eq("slug", slug)
        .eq("updated_at", version)
    : db
        .from("blog_posts")
        .insert({ ...row, ...(costRef ? { cost_ref: costRef } : {}) });
  const { data, error: failed } = await query.select().maybeSingle();
  if (failed && failed.code !== "23505")
    return error("Could not save this post.", 500);
  if (!data) return conflict();
  await audit(userId, "blog." + task.action, slug);
  return Response.json({ post: data });
}
