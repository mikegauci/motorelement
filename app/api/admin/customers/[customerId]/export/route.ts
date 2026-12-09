import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { isUuid } from "@/lib/admin/list";
import { getContactMessagesByEmail } from "@/lib/supabase/queries/contactMessages";
import {
  addCustomerEvent,
  getCustomerEvents,
  getCustomerSummary,
} from "@/lib/supabase/queries/customers";
import {
  getOrderEmails,
  getOrderEvents,
  getOrdersByCustomer,
} from "@/lib/supabase/queries/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: { customerId: string } }
) {
  const auth = await requireAdminApi();
  if (auth.response) return auth.response;
  if (!isUuid(params.customerId)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const { data: customer, error } = await getCustomerSummary(params.customerId);
  if (error) return NextResponse.json({ error }, { status: 500 });
  if (!customer) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const [events, orders, messages] = await Promise.all([
    getCustomerEvents(customer.id),
    getOrdersByCustomer(customer.id),
    customer.anonymisedAt
      ? Promise.resolve({ data: [], error: null })
      : getContactMessagesByEmail(customer.email),
  ]);
  const firstError = events.error ?? orders.error ?? messages.error;
  if (firstError) return NextResponse.json({ error: firstError }, { status: 500 });

  const orderDetails = await Promise.all(
    (orders.data ?? []).map(async (order) => {
      const [orderEvents, emails] = await Promise.all([
        getOrderEvents(order.id),
        getOrderEmails(order.id),
      ]);
      return { ...order, events: orderEvents.data ?? [], emails: emails.data ?? [] };
    })
  );

  const admin = auth.user.email ?? auth.user.id;
  await addCustomerEvent({
    customerId: customer.id,
    type: "data_exported",
    message: "Personal data export downloaded",
    data: { admin },
  });

  const body = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      exportedBy: admin,
      customer,
      customerEvents: events.data,
      orders: orderDetails,
      contactMessages: messages.data,
    },
    null,
    2
  );

  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="customer-${customer.id.slice(0, 8)}-data.json"`,
      "Cache-Control": "no-store",
    },
  });
}
