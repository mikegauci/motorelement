import { NextResponse } from "next/server";
import { audit, requireAdminApi } from "@/lib/auth/admin";
import { isUuid } from "@/lib/admin/list";
import { listContactReplies } from "@/lib/supabase/queries/contactReplies";
import { getContactMessagesByEmail } from "@/lib/supabase/queries/contactMessages";
import { getRemindersByEmail } from "@/lib/giftReminders/subscribers";
import { getSharedDesignsByCustomer } from "@/lib/sharedDesigns/designs";
import { getPurchasesByCustomer } from "@/lib/supabase/queries/giftCards";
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
  request: Request,
  { params: pendingParams }: { params: Promise<{ customerId: string }> }
) {
  const params = await pendingParams;
  const auth = await requireAdminApi(true, {
    request,
    next: isUuid(params.customerId) ? `/admin/customers/${params.customerId}` : "/admin/customers",
  });
  if (auth.response) return auth.response;
  await audit(auth.user.id, "Requested customer export", isUuid(params.customerId) ? params.customerId : undefined);
  if (!isUuid(params.customerId)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const { data: customer, error } = await getCustomerSummary(params.customerId);
  if (error) return NextResponse.json({ error }, { status: 500 });
  if (!customer) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const [events, orders, giftCards, messages, reminders] = await Promise.all([
    getCustomerEvents(customer.id),
    getOrdersByCustomer(customer.id),
    getPurchasesByCustomer(customer.id),
    customer.anonymisedAt
      ? Promise.resolve({ data: [], error: null })
      : getContactMessagesByEmail(customer.email),
    customer.anonymisedAt ? Promise.resolve({ data: null, error: null }) : getRemindersByEmail(customer.email),
  ]);
  const [replies, sharedDesigns] = await Promise.all([
    listContactReplies((messages.data ?? []).map((message) => message.id)),
    getSharedDesignsByCustomer(customer.id, (orders.data ?? []).map((order) => order.id)),
  ]);
  const firstError = events.error ?? orders.error ?? giftCards.error ?? messages.error ?? reminders.error ?? replies.error ?? sharedDesigns.error;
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
      giftCardPurchases: giftCards.data,
      giftReminders: reminders.data,
      sharedDesigns: sharedDesigns.data,
      contactMessages: messages.data,
      contactReplies: replies.data,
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
