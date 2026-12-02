import { NextResponse } from "next/server";
import { getStripe, Stripe } from "@/lib/stripe/client";
import {
  getOrderById,
  markOrderPaid,
  updateOrderPrintifyId,
} from "@/lib/supabase/queries/orders";
import { getProductById } from "@/lib/supabase/queries/products";
import { createPrintifyOrder } from "@/lib/printify/helpers";
import { buildPrintAreas } from "@/lib/printify/printAreas";

export async function POST(request: Request) {
  const body = await request.text();
  const signature = request.headers.get("stripe-signature");

  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const stripe = getStripe();

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET!
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Invalid signature";
    console.error("[stripe-webhook] Signature verification failed:", message);
    return NextResponse.json({ error: message }, { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      const orderId = session.metadata?.orderId;
      if (!orderId) {
        console.error("[stripe-webhook] Session has no orderId:", session.id);
        break;
      }

      const { data: order, error: orderError } = await getOrderById(orderId);
      if (!order) {
        console.error("[stripe-webhook] Order not found:", orderId, orderError);
        break;
      }

      const paymentIntentId =
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : session.payment_intent?.id ?? null;
      await markOrderPaid(order.id, paymentIntentId);

      const shipping = session.collected_information?.shipping_details;
      const printableItems = (order.items ?? []).filter(
        (item) =>
          item.illustrationMode === "ai" &&
          item.printifyProductId &&
          item.printifyVariantId &&
          (item.frontArtworkUrl || item.backArtworkUrl)
      );

      if (shipping?.address && printableItems.length > 0 && !order.printifyOrderId) {
        try {
          const addr = shipping.address;
          const name = shipping.name ?? "";
          const [firstName, ...lastParts] = name.split(" ");

          const printifyLineItems = await Promise.all(
            printableItems.map(async (item) => {
              const { data: dbProduct } = await getProductById(item.productId);
              const primarySide: "front" | "back" = item.frontArtworkUrl ? "front" : "back";
              const secondarySide: "front" | "back" | null =
                primarySide === "front" && item.backArtworkUrl ? "back" : null;
              return {
                product_id: item.printifyProductId!,
                variant_id: item.printifyVariantId!,
                quantity: item.quantity,
                print_areas: buildPrintAreas({
                  productType: dbProduct?.type,
                  artworkUrl: (item.frontArtworkUrl ?? item.backArtworkUrl)!,
                  artworkSide: primarySide,
                  textArtworkUrl: secondarySide ? item.backArtworkUrl : null,
                  textArtworkSide: secondarySide,
                  color: item.color,
                }),
              };
            })
          );

          const printifyOrder = await createPrintifyOrder({
            externalId: order.id,
            lineItems: printifyLineItems,
            address: {
              first_name: firstName ?? "",
              last_name: lastParts.join(" ") || "",
              email: session.customer_details?.email ?? "",
              country: addr.country ?? "US",
              region: addr.state ?? "",
              address1: addr.line1 ?? "",
              address2: addr.line2 ?? "",
              city: addr.city ?? "",
              zip: addr.postal_code ?? "",
            },
          });

          await updateOrderPrintifyId(order.id, printifyOrder.id);
          console.log(
            "[stripe-webhook] Printify order created:",
            printifyOrder.id
          );
        } catch (err) {
          console.error(
            "[stripe-webhook] Printify order failed:",
            err instanceof Error ? err.message : err
          );
        }
      }

      console.log("[stripe-webhook] checkout.session.completed:", session.id, order.id);
      break;
    }

    default:
      console.log("[stripe-webhook] Unhandled event:", event.type);
  }

  return NextResponse.json({ received: true });
}
