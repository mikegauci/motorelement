import { NextResponse } from "next/server";
import { getDropsByProductIds, getDropStock } from "@/lib/supabase/queries/drops";

export const dynamic = "force-dynamic";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_IDS = 20;

export async function GET(request: Request) {
  const ids = Array.from(
    new Set(
      (new URL(request.url).searchParams.get("ids") ?? "")
        .split(",")
        .map((id) => id.trim())
        .filter((id) => UUID_PATTERN.test(id))
    )
  ).slice(0, MAX_IDS);

  const { data: drops, error } = await getDropsByProductIds(ids);
  if (!drops) {
    console.error("[drops] Lookup failed:", error);
    return NextResponse.json({ stock: [] }, { status: 502 });
  }
  const { data: stock, error: stockError } = await getDropStock(
    Array.from(drops.values())
  );
  if (!stock) {
    console.error("[drops] Stock failed:", stockError);
    return NextResponse.json({ stock: [] }, { status: 502 });
  }

  return NextResponse.json(
    { stock: Array.from(stock.values()) },
    { headers: { "Cache-Control": "no-store" } }
  );
}
