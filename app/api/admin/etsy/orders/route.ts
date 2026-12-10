import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { EtsyNotConnectedError, isEtsyConfigured } from "@/lib/etsy/client";
import { listOpenEtsyOrders } from "@/lib/etsy/orders";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireAdminApi();
  if (auth.response) return auth.response;
  if (!isEtsyConfigured()) {
    return NextResponse.json({ configured: false, connected: false, orders: [] });
  }
  try {
    const orders = await listOpenEtsyOrders();
    return NextResponse.json({ configured: true, connected: true, orders });
  } catch (error) {
    if (error instanceof EtsyNotConnectedError) {
      return NextResponse.json({ configured: true, connected: false, orders: [], error: error.message });
    }
    console.error("[etsy] orders failed:", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { configured: true, connected: true, orders: [], error: "Could not load Etsy orders" },
      { status: 502 }
    );
  }
}
