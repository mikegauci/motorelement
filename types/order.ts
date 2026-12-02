export type OrderStatus =
  | "pending"
  | "paid"
  | "awaiting_artwork"
  | "in_production"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "refunded"
  | "fulfillment_failed";

export type OrderChannel = "web" | "etsy" | "manual";

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  quantity: number;
  size: string;
  price: number;
}

export interface Order {
  id: string;
  customerId: string;
  status: OrderStatus;
  channel: OrderChannel;
  stripePaymentId: string;
  stripeSessionId: string | null;
  printifyOrderId: string;
  total: number;
  createdAt: string;
  items?: OrderItem[];
}
