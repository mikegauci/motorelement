interface ProfitItem {
  product_id: string;
  quantity: number;
  unit_cost: number | null;
  price: number;
  line_total: number | null;
}

export interface ProfitOrder {
  channel: string;
  status: string;
  total: number;
  amount_discount: number;
  amount_refunded: number;
  printify_order_id: string | null;
  payment_fee: number | null;
  printify_cost: number | null;
  printify_shipping: number | null;
  channel_revenue: number | null;
  channel_fees: number | null;
  creator_commission: number;
  corner_commission: number;
  order_items: ProfitItem[] | null;
}

interface ProductShare {
  productId: string;
  units: number;
  revenue: number;
  profit: number;
}

interface OrderProfit {
  revenue: number;
  fees: number;
  productCost: number;
  shippingCost: number;
  commission: number;
  profit: number;
  complete: boolean;
  known: boolean;
  products: ProductShare[];
}

export function orderProfit(order: ProfitOrder): OrderProfit {
  const items = order.order_items ?? [];
  const etsy = order.channel === "etsy";
  const voided = etsy && order.status === "cancelled";
  const printed = !!order.printify_order_id && order.status !== "cancelled";
  const itemCost = (item: ProfitItem) => (item.unit_cost ?? 0) * item.quantity;

  const revenue = etsy
    ? voided ? 0 : order.channel_revenue ?? 0
    : order.total - order.amount_discount - order.amount_refunded;
  const fees = voided ? 0 : (etsy ? order.channel_fees : order.payment_fee) ?? 0;
  const productCost = printed
    ? order.printify_cost ?? items.reduce((sum, item) => sum + itemCost(item), 0)
    : 0;
  const shippingCost = printed ? order.printify_shipping ?? 0 : 0;

  const commission = order.creator_commission + order.corner_commission;

  const known = !etsy || voided || order.channel_revenue !== null;

  const weights = items.map((item) => item.line_total || item.price * item.quantity);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const totalItemCost = items.reduce((sum, item) => sum + itemCost(item), 0);
  const products = new Map<string, ProductShare>();
  items.forEach((item, index) => {
    const share = totalWeight > 0 ? weights[index] / totalWeight : 1 / items.length;
    const costShare = totalItemCost > 0 ? itemCost(item) / totalItemCost : share;
    const entry = products.get(item.product_id) ?? { productId: item.product_id, units: 0, revenue: 0, profit: 0 };
    entry.units += item.quantity;
    entry.revenue += revenue * share;
    if (known) entry.profit += (revenue - fees - shippingCost - commission) * share - productCost * costShare;
    products.set(item.product_id, entry);
  });

  return {
    revenue,
    fees,
    productCost,
    shippingCost,
    commission,
    profit: known ? revenue - fees - productCost - shippingCost - commission : 0,
    known,
    complete:
      (voided || (etsy ? order.channel_revenue !== null && order.channel_fees !== null : order.payment_fee !== null)) &&
      (!printed || (order.printify_cost !== null && order.printify_shipping !== null)),
    products: Array.from(products.values(), (entry) => ({
      ...entry,
      revenue: Math.round(entry.revenue),
      profit: Math.round(entry.profit),
    })),
  };
}
