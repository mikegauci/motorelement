import { NextResponse } from "next/server";
import { getOrdersByCustomer } from "@/lib/supabase/queries/orders";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const customerId = searchParams.get("customerId");

  if (!customerId) {
    return NextResponse.json(
      { error: "customerId query parameter is required" },
      { status: 400 }
    );
  }

  const { data, error } = await getOrdersByCustomer(customerId);

  if (error) {
    return NextResponse.json({ error }, { status: 500 });
  }

  return NextResponse.json({ orders: data });
}
