import { NextResponse } from "next/server";
import { audit, requireAdminApi } from "@/lib/auth/admin";
import { toCsv } from "@/lib/admin/csv";
import { parseListParams, type SearchParams } from "@/lib/admin/list";
import {
  CUSTOMER_CHANNELS,
  CUSTOMER_CONSENT_FILTERS,
  CUSTOMER_SORTABLE,
  getCustomerTagCounts,
  listCustomersForExport,
} from "@/lib/supabase/queries/customers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADER = [
  "email",
  "name",
  "channels",
  "orders",
  "ltv",
  "gross",
  "refunded",
  "first_order_at",
  "last_order_at",
  "tags",
  "marketing_consent",
  "marketing_consent_source",
  "marketing_consent_at",
  "anonymised",
  "created_at",
];

function dollars(cents: number) {
  return (cents / 100).toFixed(2);
}

export async function GET(request: Request) {
  const auth = await requireAdminApi(true, { request, next: "/admin/customers" });
  if (auth.response) return auth.response;
  await audit(auth.user.id, "Requested customer export", "CSV");

  const searchParams: SearchParams = Object.fromEntries(new URL(request.url).searchParams);
  const tagCounts = await getCustomerTagCounts();
  const params = parseListParams(searchParams, {
    sortable: CUSTOMER_SORTABLE,
    defaultSort: { column: "created_at", ascending: false },
    filters: {
      channel: CUSTOMER_CHANNELS,
      consent: CUSTOMER_CONSENT_FILTERS,
      tag: (tagCounts.data ?? []).map((row) => row.tag),
    },
  });

  const { data, error } = await listCustomersForExport(params);
  if (error || !data) {
    return NextResponse.json({ error: error ?? "Export failed" }, { status: 500 });
  }

  const csv = toCsv(
    HEADER,
    data.map((customer) => [
      customer.anonymisedAt ? "" : customer.email,
      customer.name,
      customer.channels.join(" "),
      customer.orderCount,
      dollars(customer.ltvCents),
      dollars(customer.grossCents),
      dollars(customer.refundedCents),
      customer.firstOrderAt,
      customer.lastOrderAt,
      customer.tags.join(" | "),
      customer.marketingConsent ? "yes" : "no",
      customer.marketingConsentSource,
      customer.marketingConsentAt,
      customer.anonymisedAt ? "yes" : "no",
      customer.createdAt,
    ])
  );

  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="customers-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
