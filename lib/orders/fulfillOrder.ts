import { prepareListedPrints } from "@/lib/customersCorner/prints";
import { requireServiceClient } from "@/lib/supabase/storage";
import { sendAdminAlert } from "@/lib/email/sendAdminAlert";
import {
  sendDesignerBrief,
  type DesignerBriefItem,
} from "@/lib/email/sendDesignerBrief";
import { submitOrder } from "@/lib/printify/submitOrder";
import { getStorefrontProductsByIds } from "@/lib/supabase/queries/products";
import {
  addOrderEvent,
  getOrderById,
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
  const { data: products } = await getStorefrontProductsByIds([item.productId]);
  const product = products?.[0];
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
    cornerImageSide: c.cornerImageSide,
    designerLayout: c.designerLayout,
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
      orderNumber: order.orderNumber,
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
  if (order.combinedShipping || order.printifyOrderId) return "already_submitted";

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
    const ready = await prepareListedPrints(items);
    const combined: OrderItem[] = [];
    if (order.hasCombinedShipping) {
      const { data, error } = await requireServiceClient().from("orders").select("id")
        .eq("offer_parent_id", order.id).eq("combined_shipping", true).eq("status", "paid");
      if (error) throw new Error(error.message);
      for (const row of data) {
        const { data: child } = await getOrderById(row.id);
        if (!child?.items?.length || child.status !== "paid") throw new Error("Shared order changed");
        combined.push(...child.items);
      }
    }
    const { printifyOrderId, payload, expressRejected } = await submitOrder({...order, items:[...ready,...combined]});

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
      data: {
        printifyOrderId,
        lineItems: payload.lineItems.length,
        shippingMethod: payload.shippingMethod,
      },
      stripeEventId,
    });
    if (expressRejected) {
      await addOrderEvent({
        orderId: order.id,
        type: "printify_express_rejected",
        message: "Printify rejected express shipping; the order was created with standard shipping",
        data: { error: expressRejected.slice(0, 2000) },
        stripeEventId,
      });
      await sendAdminAlert({
        subject: `Set express shipping in Printify for order ${order.id}`,
        orderId: order.id,
        lines: [
          ["Printify order", printifyOrderId],
          ["Customer", order.customerEmail],
          ["Printify error", expressRejected.slice(0, 4000)],
          ["Next step", "The customer paid for express shipping. Switch the Printify order to express before approving it."],
        ],
      });
    }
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
