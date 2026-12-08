import { sendAdminAlert } from "@/lib/email/sendAdminAlert";
import {
  sendDesignerBrief,
  type DesignerBriefItem,
} from "@/lib/email/sendDesignerBrief";
import { submitOrder } from "@/lib/printify/submitOrder";
import { getProductById } from "@/lib/supabase/queries/products";
import {
  addOrderEvent,
  transitionOrderStatus,
  updateOrderPrintifyId,
} from "@/lib/supabase/queries/orders";
import type { Order, OrderItem } from "@/types/order";

type FulfillmentOutcome =
  | "submitted"
  | "dry_run"
  | "awaiting_artwork"
  | "already_submitted"
  | "failed";

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function toDesignerBrief(item: OrderItem): Promise<DesignerBriefItem> {
  const { data: product } = await getProductById(item.productId);
  const c = item.customization ?? {};
  return {
    productType: product?.type ?? "product",
    productName: product?.name,
    color: item.color ?? "",
    customerPhotoUrl: c.customerPhotoUrl ?? "",
    customerNotes: c.customerNotes,
    aiArtworkUrl: c.aiArtworkUrl,
    backgroundUrl: c.backgroundUrl,
    requestedText: c.requestedText,
    artworkSide: c.artworkSide,
    textPlacement: c.textPlacement,
    textCorner: c.textCorner,
    cornerImageUrl: c.cornerImageUrl,
    cornerImageLabel: c.cornerImageLabel,
    includeSourceFiles: item.includeSourceFiles,
    designerPriority: item.designerPriority,
  };
}

async function sendDesignerBriefs(
  order: Order,
  designerItems: OrderItem[],
  stripeEventId?: string
): Promise<void> {
  try {
    const briefs = await Promise.all(designerItems.map(toDesignerBrief));
    const data = await sendDesignerBrief(briefs, {
      orderId: order.id,
      customerEmail: order.customerEmail,
    });
    await addOrderEvent({
      orderId: order.id,
      type: "designer_brief_sent",
      message: `Designer brief sent for ${briefs.length} item(s)`,
      data: { emailId: data?.id ?? null },
      stripeEventId,
    });
  } catch (err) {
    const message = errorMessage(err);
    console.error("[fulfillment] designer brief failed", order.id, message);
    await addOrderEvent({
      orderId: order.id,
      type: "designer_brief_failed",
      message,
      stripeEventId,
    });
    await sendAdminAlert({
      subject: `Designer brief failed for order ${order.id}`,
      orderId: order.id,
      lines: [
        ["Customer", order.customerEmail],
        ["Error", message],
      ],
    });
  }
}

export async function fulfillOrder(
  order: Order,
  stripeEventId?: string
): Promise<FulfillmentOutcome> {
  if (order.printifyOrderId) return "already_submitted";

  const items = order.items ?? [];
  const designerItems = items.filter(
    (item) => item.illustrationMode === "designer" && !item.artworkApprovedAt
  );

  if (designerItems.length > 0) {
    await transitionOrderStatus(order.id, ["paid"], "awaiting_artwork");
    await addOrderEvent({
      orderId: order.id,
      type: "awaiting_artwork",
      message:
        designerItems.length === items.length
          ? "Waiting for designer artwork"
          : "Waiting for designer artwork; AI items are held so the order ships as one Printify order",
      stripeEventId,
    });
    await sendDesignerBriefs(order, designerItems, stripeEventId);
    return "awaiting_artwork";
  }

  try {
    const { printifyOrderId, payload } = await submitOrder(order);

    if (!printifyOrderId) {
      await addOrderEvent({
        orderId: order.id,
        type: "printify_dry_run",
        message: "PRINTIFY_DRY_RUN is on; order not sent to Printify",
        data: { payload },
        stripeEventId,
      });
      return "dry_run";
    }

    await updateOrderPrintifyId(order.id, printifyOrderId);
    await addOrderEvent({
      orderId: order.id,
      type: "printify_submitted",
      message: `Printify order ${printifyOrderId} created`,
      data: { printifyOrderId, lineItems: payload.lineItems.length },
      stripeEventId,
    });
    return "submitted";
  } catch (err) {
    const message = errorMessage(err);
    console.error("[fulfillment] Printify submit failed", order.id, message);
    await transitionOrderStatus(order.id, ["paid"], "fulfillment_failed");
    await addOrderEvent({
      orderId: order.id,
      type: "fulfillment_failed",
      message: message.slice(0, 2000),
      stripeEventId,
    });
    await sendAdminAlert({
      subject: `Printify submission failed for order ${order.id}`,
      orderId: order.id,
      lines: [
        ["Customer", order.customerEmail],
        ["Total", `$${(order.total / 100).toFixed(2)}`],
        ["Error", message.slice(0, 4000)],
        ["Next step", "Payment succeeded. Fix the cause and resubmit the order to Printify."],
      ],
    });
    return "failed";
  }
}
