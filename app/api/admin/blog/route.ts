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
} from "@/lib/blog/model";
import { providerProblem, research } from "@/lib/blog/generate";
import { CoverError, createCovers } from "@/lib/blog/cover";
export const maxDuration = 300;
const error = (message: string, status = 400) =>
  Response.json({ error: message }, { status });
const key = z.object({ slug: slugSchema, version: z.string().nullable() });
const input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("generate"),
    topic: z.string().trim().min(3).max(500),
  }),
  z.object({
    action: z.literal("image"),
    title: z.string().trim().min(3).max(110),
    description: z.string().max(260),
    category: article.shape.category,
    body: z.string().max(30000),
    note: z.string().trim().max(500),
    current: z
      .object({ file: studioFile, alt: z.string().max(200) })
      .nullable(),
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

export async function GET(request: Request) {
  const auth = await requireAdminApi();
  if (auth.response) return auth.response;
  const file = studioFile.safeParse(
    new URL(request.url).searchParams.get("file"),
  );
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
  const db = requireServiceClient();
  if (request.headers.get("content-type")?.startsWith("image/")) {
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > 4_000_000)
      return error("Export a Studio image smaller than 4 MB.");
    const image = await sharp(Buffer.from(bytes), {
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
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return error(
      "Check the article fields, slug and HTTPS source links. " +
        parsed.error.issues[0].path.join("."),
    );
  const task = parsed.data;
  if (task.action === "generate") {
    if (!process.env.OPENAI_API_KEY)
      return error("Set OPENAI_API_KEY on the server to enable research.", 503);
    const limited = await enforceRateLimits([
      { key: "blog:" + auth.user.id, limit: 12, windowSec: 3600 },
    ]);
    if (limited) return limited;
    try {
      const content = await research(task.topic);
      await audit(auth.user.id, "blog.generate");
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
      { key: "blog-image:" + auth.user.id, limit: 30, windowSec: 3600 },
    ]);
    if (limited) return limited;
    const file = task.current
      ? await db.storage.from("blog-studio").download(task.current.file)
      : null;
    if (file && !file.data) return error("Image missing", 404);
    try {
      const [cover] = await createCovers({
        story: task,
        count: 1,
        note: task.note,
        current:
          file?.data && task.current
            ? {
                image: Buffer.from(await file.data.arrayBuffer()),
                alt: task.current.alt,
              }
            : undefined,
        deadline: Date.now() + 280000,
      });
      await audit(auth.user.id, "blog.image");
      return Response.json({ cover });
    } catch (e) {
      const reason =
        e instanceof CoverError ? e.message : "Unexpected response";
      console.error("[blog] image", reason);
      return reason === "moderation_blocked"
        ? error(
            "OpenAI refused this image. Change the prompt and try again.",
            422,
          )
        : error(
            providerProblem(reason) ??
              "The image could not be created. Please try again.",
            502,
          );
    }
  }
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
    await audit(auth.user.id, "blog.delete", slug);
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
  ] as const) {
    if (!file) continue;
    const { data } = await db.storage.from("blog-studio").exists(file);
    if (!data) return error(message);
  }
  const row = {
    slug,
    content: task.content,
    publish_at,
    updated_at: new Date().toISOString(),
  };
  const query = existing
    ? db
        .from("blog_posts")
        .update(row)
        .eq("slug", slug)
        .eq("updated_at", version)
    : db.from("blog_posts").insert(row);
  const { data, error: failed } = await query.select().maybeSingle();
  if (failed && failed.code !== "23505")
    return error("Could not save this post.", 500);
  if (!data) return conflict();
  await audit(auth.user.id, "blog." + task.action, slug);
  return Response.json({ post: data });
}
