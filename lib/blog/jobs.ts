import { siteUrl } from "@/lib/email/layout";
import { withBlogCosts } from "@/lib/generation/jobs";
import { requireServiceClient } from "@/lib/supabase/storage";
import { createCovers, imageProblem } from "./cover";
import { DraftSaveError, saveDraft } from "./drafts";
import { createFigures } from "./figures";
import { providerProblem, research } from "./generate";
import {
  addCovers,
  article,
  chosenVersion,
  figuresWanted,
  showcaseSources,
  slugSchema,
  type Post,
} from "./model";
import {
  STALLED_MS,
  nextStep,
  type BlogJob,
  type BlogStep,
} from "./progress";
import { drawShowcase, finishShowcase } from "./showcase";
import { slugFor, WEEKLY_COVERS } from "./weekly";

const RECENT_JOBS = 6;
const FIELDS =
  "id, topic, cost_ref, slug, step, status, problem, updated_at, recovered" as const;

type JobRow = {
  id: string;
  topic: string;
  cost_ref: string;
  slug: string | null;
  step: BlogStep | "done";
  status: BlogJob["status"];
  problem: string | null;
  recovered: boolean;
  updated_at: string;
};
type Turn = { id: string; version: string };

class JobError extends Error {}

const table = () => requireServiceClient().from("blog_jobs");
const stalled = (job: JobRow, now = Date.now()) =>
  job.status === "running" && now - Date.parse(job.updated_at) > STALLED_MS;

async function move(
  { id, version }: Turn,
  from: BlogJob["status"],
  patch: Partial<JobRow>,
): Promise<JobRow | null> {
  const { data, error } = await table()
    .update({
      ...patch,
      updated_at: new Date(
        Math.max(Date.now(), Date.parse(version) + 1),
      ).toISOString(),
    })
    .eq("id", id)
    .eq("updated_at", version)
    .eq("status", from)
    .select(FIELDS)
    .maybeSingle();
  if (error) throw new JobError("The progress could not be saved.");
  return data;
}

const turnOf = (job: JobRow): Turn => ({
  id: job.id,
  version: job.updated_at,
});

export async function startJob(topic: string, origin: string) {
  const { data, error } = await table()
    .insert({ topic })
    .select(FIELDS)
    .single();
  if (error) throw new JobError("The post could not be started.");
  await passOn(data, origin);
}

export async function resumeJob(id: string, origin: string) {
  const { data: job } = await table()
    .select(FIELDS)
    .eq("id", id)
    .maybeSingle<JobRow>();
  if (!job || job.step === "done" || (job.status !== "failed" && !stalled(job)))
    return false;
  const next = await move(turnOf(job), job.status, {
    status: "running",
    problem: null,
  });
  if (!next) return false;
  await passOn(next, origin);
  return true;
}

// A single automatic retry per step bounds paid work even if a provider
// repeatedly times out. Explicit failures still require an editor's decision.
export async function recoverStalledJobs(origin: string) {
  const { data, error } = await table()
    .select(FIELDS)
    .eq("status", "running")
    .eq("recovered", false)
    .lt("updated_at", new Date(Date.now() - STALLED_MS).toISOString())
    .order("updated_at")
    .limit(3)
    .returns<JobRow[]>();
  if (error) throw new JobError("Unable to read stalled jobs.");
  const results = await Promise.all(data.map(async (job) => {
    const next = await move(turnOf(job), "running", { recovered: true });
    if (!next) return false;
    await passOn(next, origin);
    return true;
  }));
  return results.filter(Boolean).length;
}

export async function dismissJob(id: string) {
  const { data: job } = await table()
    .select(FIELDS)
    .eq("id", id)
    .maybeSingle<JobRow>();
  if (!job) return true;
  if (job.status === "running" && !stalled(job)) return false;
  const { data } = await table()
    .delete()
    .eq("id", id)
    .eq("updated_at", job.updated_at)
    .select("id")
    .maybeSingle();
  return Boolean(data);
}

export async function listJobs(): Promise<BlogJob[]> {
  const { data, error } = await table()
    .select(FIELDS)
    .order("created_at", { ascending: false })
    .limit(RECENT_JOBS)
    .returns<JobRow[]>();
  if (error) throw new JobError("Unable to read progress.");
  const now = Date.now();
  return data.map((job) => {
    const { id, topic, slug, step } = job;
    const lost = stalled(job, now);
    return {
      id,
      topic,
      slug,
      step,
      status: lost ? "failed" : job.status,
      problem: lost ? "This step stopped before it finished." : job.problem,
      elapsed: Math.max(0, now - Date.parse(job.updated_at)),
    };
  });
}

async function passOn(job: JobRow, origin: string) {
  const base = process.env.VERCEL_ENV === "production" ? siteUrl() : origin;
  const response = await fetch(base + "/api/cron/blog-post", {
    method: "POST",
    redirect: "manual",
    headers: {
      Authorization: "Bearer " + process.env.CRON_SECRET,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(turnOf(job)),
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  if (response?.status === 202) return;
  console.error("[blog-post] next step not started", response?.status);
  await move(turnOf(job), "running", {
    status: "failed",
    problem: "The next step could not start.",
  });
}

export function claimTurn(turn: Turn) {
  return move(turn, "running", {});
}

type JobPost = Post & { figures_pending: number };

async function readPost(slug: string): Promise<JobPost> {
  const { data } = await requireServiceClient()
    .from("blog_posts")
    .select("slug, content, publish_at, updated_at, figures_pending")
    .eq("slug", slug)
    .maybeSingle();
  if (!data) throw new JobError("The draft was deleted.");
  if (data.publish_at)
    throw new JobError("The post was scheduled or published.");
  return data as unknown as JobPost;
}

async function writeArticle(job: JobRow): Promise<string> {
  const db = requireServiceClient();
  const { data: saved } = await db
    .from("blog_posts")
    .select("slug")
    .eq("cost_ref", job.cost_ref)
    .maybeSingle();
  if (saved) return saved.slug;
  const content = article.parse(await research(job.topic));
  const base = slugFor(content.title);
  for (const slug of [
    base,
    base.slice(0, 91).replace(/-$/, "") + "-" + job.id.slice(0, 8),
  ]) {
    const { error } = await db.from("blog_posts").insert({
      slug: slugSchema.parse(slug),
      content,
      publish_at: null,
      cost_ref: job.cost_ref,
    });
    if (!error) return slug;
    if (error.code !== "23505") break;
  }
  throw new JobError("The article could not be saved.");
}

async function runStep(job: JobRow, deadline: number): Promise<Partial<JobRow>> {
  const step = job.step as BlogStep;
  if (step === "article")
    return { slug: await writeArticle(job), step: nextStep(step) };
  if (!job.slug) throw new JobError("The draft was deleted.");
  const { slug } = job;
  const post = await readPost(slug);
  const { content } = post;
  if (step === "cover") {
    const missing = WEEKLY_COVERS - (content.options?.length ?? 0);
    if (missing > 0) {
      const covers = await createCovers({
        story: content,
        count: missing,
        deadline,
      });
      await saveDraft(post, addCovers(content, covers, !content.image));
      if (covers.length < missing)
        throw new JobError(
          "Some covers were saved. Continue to retry the missing ones.",
        );
    }
  }
  if (step === "figures" && (!content.figures || post.figures_pending)) {
    const existing = content.figures ?? [];
    const selected = existing.map(chosenVersion);
    const count = post.figures_pending || figuresWanted(content.body);
    const added = await createFigures({
      story: content,
      count,
      mode: "auto",
      shown: [content.alt, ...selected.map((v) => v.alt)],
      usedSources: selected.flatMap((v) => v.credit?.sourceUrl ?? []),
      deadline,
    });
    const figures = [...existing, ...added];
    const missing = count - added.length;
    await saveDraft(post, { ...content, figures }, missing);
    if (missing > 0)
      throw new JobError(
        `Saved ${figures.length} of ${figures.length + missing} images. Continue to retry the missing ones.`,
      );
  }
  if (step === "artwork" && content.showcase === undefined) {
    const showcase = await drawShowcase({
      story: content,
      sources: showcaseSources(content),
      product: content.product,
      turn: Math.floor(Math.random() * 30),
      deadline,
    });
    await saveDraft(post, { ...content, showcase });
  }
  if (step === "mockup" && content.showcase && !content.showcase.mockup) {
    const showcase = await finishShowcase({
      current: content.showcase,
      deadline,
    });
    await saveDraft(post, { ...content, showcase });
  }
  return { step: nextStep(step) };
}

function jobProblem(e: unknown, step: BlogJob["step"]) {
  if (e instanceof JobError || e instanceof DraftSaveError) return e.message;
  if (step === "article")
    return (
      (e instanceof Error && providerProblem(e.message)) ||
      "The research didn't finish or found no usable sources."
    );
  return imageProblem(e).message;
}

export async function runTurn(job: JobRow, origin: string, deadline: number) {
  let next: JobRow | null;
  try {
    const patch = await withBlogCosts(job.cost_ref, () =>
      runStep(job, deadline),
    );
    next = await move(turnOf(job), "running", {
      ...patch,
      recovered: false,
      ...(patch.step === "done" ? { status: "done" as const } : {}),
    });
  } catch (e) {
    console.error(
      "[blog-post] " + job.step,
      e instanceof Error ? e.message : "Unknown error",
    );
    await move(turnOf(job), "running", {
      status: "failed",
      problem: jobProblem(e, job.step),
    });
    return;
  }
  if (next?.status === "running") await passOn(next, origin);
}
