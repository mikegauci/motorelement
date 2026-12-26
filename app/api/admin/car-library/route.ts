import { NextResponse, type NextRequest } from "next/server";
import { parseListParams } from "@/lib/admin/list";
import { requireAdminApi } from "@/lib/auth/admin";
import { listCarPhotos } from "@/lib/supabase/queries/carLibrary";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.response) return auth.response;
  const params = parseListParams<"make" | "flag">(Object.fromEntries(request.nextUrl.searchParams), {
    pageSize: 12,
    sortable: [],
    defaultSort: { column: "created_at", ascending: false },
  });
  const { data, error } = await listCarPhotos(params);
  if (error !== null) return NextResponse.json({ error }, { status: 500 });
  return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
}
