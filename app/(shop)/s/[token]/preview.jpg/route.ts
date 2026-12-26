import { renderLinkPreview } from "@/lib/sharedDesigns/picture";
import { sharedImageResponse } from "@/lib/sharedDesigns/respond";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  return sharedImageResponse(params, (picture, { theme }) => renderLinkPreview(picture, theme));
}
