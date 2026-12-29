import { storefrontName } from "@/lib/shop/productNames";
import { requireAdminApi } from "@/lib/auth/admin";
import { createClient } from "@/lib/supabase/server";
import { ATTENTION_CONDITION } from "@/lib/supabase/queries/orders";
import { isUuid, orIlike } from "@/lib/admin/list";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { response } = await requireAdminApi();
  if (response) return response;
  const db = await createClient();
  const q = new URL(request.url).searchParams.get("q")?.trim().slice(0, 100);
  const json = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

  if (!q) {
    const count = { count: "exact", head: true } as const;
    const [orders, messages] = await Promise.all([
      db.from("orders").select("id", count).or(ATTENTION_CONDITION),
      db.from("contact_messages").select("id", count).eq("status", "new"),
    ]);
    if (orders.error || messages.error) return json(null, 500);
    return json({ orders: orders.count, messages: messages.count });
  }

  if (q.length < 2 || !orIlike(["name"], q)) return json([]);
  const filter = (...columns: string[]) => isUuid(q) ? `id.eq.${q}` : orIlike(columns, q)!;
  const number = /^#?(\d{1,9})$/.exec(q)?.[1];
  const orderFilter = filter("customer_email", "external_order_id", "shipping_address->>name", "printify_order_id");
  const [orders, customers, products, messages] = await Promise.all([
    db.from("orders").select("id,order_number,customer_email,external_order_id")
      .or(number ? `order_number.eq.${number},${orderFilter}` : orderFilter)
      .order("created_at", { ascending: false }).limit(4),
    db.from("customer_summaries").select("id,email,name").or(filter("name", "email")).limit(4),
    db.from("products").select("id,name").or(filter("name", "slug")).limit(4),
    db.from("contact_messages").select("id,email,subject").or(filter("name", "subject", "email", "order_number"))
      .order("created_at", { ascending: false }).limit(4),
  ]);
  if (orders.error || customers.error || products.error || messages.error) return json(null, 500);
  return json([
    ...orders.data.map(o => ({ href: "/admin/orders/" + o.id, label: `Order · ${o.order_number ? "#" + o.order_number : o.external_order_id || o.id.slice(0,8)} · ${o.customer_email ?? ""}` })),
    ...customers.data.map(c => ({ href: "/admin/customers/" + c.id, label: `Customer · ${c.name || ""} ${c.email}` })),
    ...products.data.map(p => ({ href: "/admin/products/" + p.id, label: "Product · " + storefrontName(p.name) })),
    ...messages.data.map(m => ({ href: "/admin/messages/" + m.id, label: `Message · ${m.subject || m.email}` })),
  ]);
}
