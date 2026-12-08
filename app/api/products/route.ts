import { NextResponse } from "next/server";
import { getActiveProducts } from "@/lib/supabase/queries/products";

export async function GET() {
  const { data, error } = await getActiveProducts();

  if (error) {
    return NextResponse.json({ error }, { status: 500 });
  }

  return NextResponse.json({ products: data });
}
