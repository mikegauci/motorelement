import {
  claimDraft,
  draftReport,
  logged,
  refuseCron,
  saveDraft,
  weeklyRows,
} from "@/lib/blog/drafts";
import { showcaseSources } from "@/lib/blog/model";
import { drawShowcase, finishShowcase } from "@/lib/blog/showcase";
import { fillShowcases } from "@/lib/blog/weekly";
import { withBlogCosts } from "@/lib/generation/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const JOB = "blog-showcase";

export async function GET(request: Request) {
  const refused = refuseCron(request);
  if (refused) return refused;
  const deadline = Date.now() + 280000;
  const now = new Date();
  const missing = await fillShowcases(await weeklyRows(now), now, {
    claim: (key) => claimDraft(JOB, key),
    draw: (story, turn, costRef) =>
      logged(
        JOB,
        withBlogCosts(costRef, () =>
          drawShowcase({
            story,
            sources: showcaseSources(story),
            product: story.product,
            turn,
            deadline,
          }),
        ),
      ),
    finish: (current, costRef) =>
      logged(
        JOB,
        withBlogCosts(costRef, () => finishShowcase({ current, deadline })),
      ),
    save: saveDraft,
  });
  return draftReport(JOB, missing);
}
