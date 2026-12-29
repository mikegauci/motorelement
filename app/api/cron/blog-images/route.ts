import {
  claimDraft,
  draftReport,
  logged,
  refuseCron,
  saveDraft,
  weeklyRows,
} from "@/lib/blog/drafts";
import { createFigures } from "@/lib/blog/figures";
import { withBlogCosts } from "@/lib/generation/jobs";
import { fillFigures } from "@/lib/blog/weekly";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const JOB = "blog-images";

export async function GET(request: Request) {
  const refused = refuseCron(request);
  if (refused) return refused;
  const deadline = Date.now() + 280000;
  const now = new Date();
  const missing = await fillFigures(await weeklyRows(now), now, {
    claim: (slot) => claimDraft(JOB, slot),
    create: (story, count, costRef) =>
      logged(
        JOB,
        withBlogCosts(costRef, () =>
          createFigures({
            story,
            count,
            mode: "auto",
            shown: [story.alt],
            deadline,
          }),
        ),
      ),
    save: saveDraft,
  });
  return draftReport(JOB, missing);
}
