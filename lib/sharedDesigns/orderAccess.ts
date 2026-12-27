import { verifyShareToken } from "@/lib/marketing/orderLinks";
import { getCustomerOrdersByEmail, getOrderById, getOrderByStripeSessionId } from "@/lib/supabase/queries/orders";
import type { Order } from "@/types/order";
import { signedInEmail } from "./designs";
import type { OrderShareAccess } from "./path";

function orThrow<T>({ data, error }: { data: T | null; error: string | null }) {
  if (error) throw new Error(`Shared design order: ${error}`);
  return data;
}

export async function orderFor(access: OrderShareAccess, itemId: string): Promise<Order | null> {
  if (access.via === "order") return orThrow(await getOrderByStripeSessionId(access.sessionId));
  if (access.via === "email") {
    const link = verifyShareToken(access.token);
    return link && orThrow(await getOrderById(link.orderId));
  }
  const email = await signedInEmail();
  const orders = email ? orThrow(await getCustomerOrdersByEmail(email)) : null;
  return orders?.find((order) => order.items?.some(({ id }) => id === itemId)) ?? null;
}
