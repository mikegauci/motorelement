export type OrderStatus =
  | "pending"
  | "paid"
  | "awaiting_artwork"
  | "in_production"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "expired"
  | "refunded"
  | "fulfillment_failed";

export type OrderChannel = "web" | "etsy" | "manual";

export type IllustrationMode = "ai" | "designer";

export interface OrderItemCustomization {
  artworkSide?: "front" | "back";
  thumbnailUrl?: string;
  downloadFullUrl?: string;
  downloadCarOnlyUrl?: string;
  downloadTextUrl?: string;
  customerPhotoUrl?: string;
  customerNotes?: string;
  aiArtworkUrl?: string;
  backgroundUrl?: string;
  requestedText?: string;
  textPlacement?: "same" | "opposite";
  textCorner?: string;
  cornerImageUrl?: string;
  cornerImageLabel?: string;
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  quantity: number;
  size: string;
  color: string | null;
  price: number;
  addonsTotal: number;
  lineTotal: number;
  printifyProductId: string | null;
  printifyVariantId: number | null;
  illustrationMode: IllustrationMode;
  frontArtworkUrl: string | null;
  backArtworkUrl: string | null;
  downloadArtwork: boolean;
  includeSourceFiles: boolean;
  designerPriority: boolean;
  customization: OrderItemCustomization;
}

export interface Order {
  id: string;
  customerId: string | null;
  status: OrderStatus;
  channel: OrderChannel;
  stripePaymentId: string;
  stripeSessionId: string | null;
  printifyOrderId: string;
  total: number;
  createdAt: string;
  customerEmail: string | null;
  shippingAddress: OrderShippingAddress | null;
  paidAt: string | null;
  items?: OrderItem[];
}

export interface OrderShippingAddress {
  name: string;
  phone?: string | null;
  line1: string;
  line2?: string | null;
  city: string;
  state?: string | null;
  postalCode: string;
  country: string;
}
