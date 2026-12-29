"use client";
import { useEffect, useEffectEvent, useState } from "react";
import type { Post } from "@/lib/blog/model";
import { jobProgress, type BlogJob } from "@/lib/blog/progress";

const POLL_MS = 4000;
const link = "underline hover:text-red-300 disabled:opacity-40";

function Job({
  job,
  now,
  readAt,
  act,
  open,
}: {
  job: BlogJob;
  now: number;
  readAt: number;
  act: (action: "resume-post" | "dismiss-post", id: string) => void;
  open: (slug: string) => void;
}) {
  const { percent, label } = jobProgress({
    ...job,
    elapsed: job.elapsed + Math.max(0, now - readAt),
  });
  const failed = job.status === "failed";
  return (
    <li className="border-t border-zinc-800 py-4 first:border-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <p className="min-w-0 break-words font-semibold">{job.topic}</p>
        <p className="tabular-nums">{percent}%</p>
      </div>
      <div
        role="progressbar"
        aria-label={"Progress: " + job.topic}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`${percent}%, ${label}`}
        className="my-2 h-2 overflow-hidden rounded-full bg-zinc-800"
      >
        <div
          className={
            "h-full rounded-full transition-[width] duration-700 motion-reduce:transition-none " +
            (failed
              ? "bg-amber-500"
              : job.status === "done"
                ? "bg-emerald-500"
                : "bg-red-600")
          }
          style={{ width: percent + "%" }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-zinc-300">
        <span className={failed ? "text-amber-200" : ""}>
          {failed ? `Stopped at: ${label}. ${job.problem ?? ""}` : label}
        </span>
        {failed && (
          <button className={link} onClick={() => act("resume-post", job.id)}>
            Continue
          </button>
        )}
        {job.slug && job.status !== "running" && (
          <button className={link} onClick={() => open(job.slug!)}>
            Open draft
          </button>
        )}
        {job.status !== "running" && (
          <button className={link} onClick={() => act("dismiss-post", job.id)}>
            Remove from list
          </button>
        )}
      </div>
    </li>
  );
}

export function Jobs({
  jobs,
  setJobs,
  onPosts,
  open,
  request,
  notify,
}: {
  jobs: BlogJob[];
  setJobs: (jobs: BlogJob[]) => void;
  onPosts: (posts: Post[]) => void;
  open: (slug: string) => void;
  request: (payload: object) => Promise<{ jobs?: BlogJob[] }>;
  notify: (message: string) => void;
}) {
  const [now, setNow] = useState(0);
  const [readAt, setReadAt] = useState(0);
  const [offline, setOffline] = useState(false);
  const running = jobs.some((j) => j.status === "running");

  const poll = useEffectEvent(async () => {
    const response = await fetch("/api/admin/blog?jobs=1").catch(() => null);
    const data = response?.ok ? await response.json().catch(() => null) : null;
    setOffline(!data);
    if (!data) return;
    const at = Date.now();
    setReadAt(at);
    setNow(at);
    setJobs(data.jobs);
    onPosts(data.posts);
  });

  useEffect(() => {
    if (!running) return;
    const first = setTimeout(poll, 0);
    const polling = setInterval(poll, POLL_MS);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearTimeout(first);
      clearInterval(polling);
      clearInterval(clock);
    };
  }, [running]);

  async function act(action: "resume-post" | "dismiss-post", id: string) {
    try {
      const { jobs: next } = await request({ action, id });
      if (next) {
        const at = Date.now();
        setReadAt(at);
        setNow(at);
        setJobs(next);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "Request failed.");
    }
  }

  if (!jobs.length) return null;
  return (
    <section
      aria-label="Posts being created"
      className="mb-5 min-w-0 rounded-lg border border-zinc-800 bg-zinc-900/60 p-5"
    >
      <h2 className="font-semibold">Your generated posts</h2>
      {running && (
        <p className="mt-1 text-zinc-300">
          {offline
            ? "Can't read the progress right now. The post is still being created. Trying again…"
            : "You can close this page. The post keeps going and is saved as a draft."}
        </p>
      )}
      <ul className="mt-3">
        {jobs.map((job) => (
          <Job
            key={job.id}
            job={job}
            now={now}
            readAt={readAt}
            act={act}
            open={open}
          />
        ))}
      </ul>
    </section>
  );
}
