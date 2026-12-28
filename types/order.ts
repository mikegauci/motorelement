import type { ProductType } from "@/types/product";
import type { DesignerLayout } from "@/lib/shop/designerLayout";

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

export type OrderShippingMethod = "standard" | "express";

export type IllustrationMode = "ai" | "designer";

export interface ListedDesign {
  id: string;
  slug: string;
  name: string;
  source: { type: ProductType; mainSide: "front" | "back"; front?: string; back?: string };
}

export interface OrderItemCustomization {
  artworkSide?: "front" | "back";
  thumbnailUrl?: string;
  downloadFullUrl?: string;
  downloadCarOnlyUrl?: string;
  downloadSecondCarUrl?: string;
  customerPhotoUrl?: string;
  customerNotes?: string;
  aiArtworkUrl?: string;
  backgroundUrl?: string;
  requestedText?: string;
  textPlacement?: "same" | "opposite";
  textCorner?: string;
  cornerImageUrl?: string;
  cornerImageLabel?: string;
  cornerImageSide?: "front" | "back";
  designerLayout?: DesignerLayout;
  cornerPhotoRef?: string;
  cornerMockupUrl?: string;
  teeDesign?: string;
  teePosition?: string;
  lineKind?: "bundle" | "brand";
  bundleDiscountPercent?: number;
  listPrice?: number;
  ownerLinkPercent?: number;
  dropBackgroundUrl?: string;
  dropBackgroundLabel?: string;
  oppositeSide?: "front" | "back";
  oppositeSideFee?: number;
  listing?: ListedDesign;
  listingFee?: { types: ("apparel" | "poster" | "canvas")[]; amount: number };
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
  customersCornerOptIn: boolean;
  generatedCarImageId: string | null;
  artworkApprovedAt: string | null;
  artworkApprovedBy: string | null;
  customization: OrderItemCustomization;
}

export interface OrderEvent {
  id: string;
  orderId: string;
  type: string;
  message: string | null;
  data: Record<string, unknown>;
  createdAt: string;
}

export interface OrderEmailRecord {
  id: string;
  type: string;
  recipient: string;
  status: string;
  error: string | null;
  attempts: number;
  sentAt: string | null;
  updatedAt: string;
}

export interface Order {
  offerParentId?: string | null;
  offerStage?: "confirmation" | "artwork" | null;
  offerTerms?: Partial<Record<"confirmation" | "artwork", { percent: number; freeShipping: boolean; expiryHours: number }>> | null;
  combinedShipping?: boolean;
  hasCombinedShipping?: boolean;
  id: string;
  customerId: string | null;
  status: OrderStatus;
  channel: OrderChannel;
  externalOrderId: string | null;
  orderNumber: number | null;
  stripePaymentId: string;
  stripeSessionId: string | null;
  printifyOrderId: string;
  total: number;
  amountDiscount: number;
  discountCode: string | null;
  shippingMethod: OrderShippingMethod;
  amountShipping: number;
  amountRefunded: number;
  giftCardAmount: number;
  giftCardRefunded: number;
  promotionCodeId: string | null;
  marketingOptIn: boolean;
  createdAt: string;
  customerEmail: string | null;
  shippingAddress: OrderShippingAddress | null;
  paidAt: string | null;
  printifyStatus: string | null;
  printifyStatusAt: string | null;
  trackingCarrier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  shipments: OrderShipment[];
  items?: OrderItem[];
}

export interface OrderShipment {
  carrier: string;
  trackingNumber: string;
  trackingUrl: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  lineItemIds: string[];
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
