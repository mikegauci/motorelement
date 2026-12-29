import { after } from "next/server";
import { z } from "zod";
import { isCronRequest } from "@/lib/api/cron";
import { claimTurn, recoverStalledJobs, runTurn } from "@/lib/blog/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const turn = z.object({ id: z.uuid(), version: z.string().min(1).max(40) });

export async function POST(request: Request) {
  const deadline = Date.now() + 270000;
  if (!isCronRequest(request))
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = turn.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ error: "Invalid step" }, { status: 400 });
  const job = await claimTurn(parsed.data);
  if (!job)
    return Response.json({ error: "Already started" }, { status: 409 });
  const { origin } = new URL(request.url);
  after(() => runTurn(job, origin, deadline));
  return Response.json({ ok: true }, { status: 202 });
}

export async function GET(request: Request) {
  if (!isCronRequest(request) || process.env.VERCEL_ENV !== "production")
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  const recovered = await recoverStalledJobs(new URL(request.url).origin);
  return Response.json({ recovered });
}
