import { isCronRequest } from "@/lib/api/cron";
import { NextResponse } from "next/server";
import { requireServiceClient } from "@/lib/supabase/storage";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = requireServiceClient();
    const { error } = await supabase.from("products").select("id").limit(1);

    if (error) {
      throw error;
    }

    const { data, error: scanError } = await supabase.rpc("abandoned_artwork");
    if (scanError) throw scanError;
    const paths = (data ?? []).map((row: { path: string }) => row.path);
    if (paths.length) {
      const { error: removeError } = await supabase.storage.from("private-artwork").remove(paths);
      if (removeError) throw removeError;
    }
    return NextResponse.json({ removed: paths.length, ok: true, timestamp: new Date().toISOString() });
  } catch (error) {
    console.error("Supabase heartbeat failed:", error);
    return NextResponse.json({ ok: false, error: "Heartbeat failed" }, { status: 500 });
  }
}
