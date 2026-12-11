import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { readJsonBody } from "@/lib/api/imageInput";
import {
  CheckoutValidationError,
  priceCheckoutItems,
} from "@/lib/checkout/pricing";
import { fulfillOrder } from "@/lib/orders/fulfillOrder";
import { sendPrintifyOrderToProduction } from "@/lib/printify/helpers";
import {
  addOrderEvent,
  createManualOrder,
  getOrderById,
  linkOrderCustomer,
} from "@/lib/supabase/queries/orders";
import { upsertCustomerByEmail } from "@/lib/supabase/queries/customers";
import type { OrderShippingAddress } from "@/types/order";

export const runtime = "nodejs";

const FALLBACK_EMAIL = "info@motorelement.com";
const ETSY_ORDER_PATTERN = /^[A-Za-z0-9-]{1,40}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const COUNTRY_PATTERN = /^[A-Z]{2}$/;
const MAX_FIELD = 200;
const MAX_NOTES = 1000;

type StudioLineBody = {
  productId?: unknown;
  size?: unknown;
  color?: unknown;
  quantity?: unknown;
  artwork?: { front?: unknown; back?: unknown };
  thumbnailUrl?: unknown;
  label?: unknown;
};

type StudioOrderBody = {
  lines?: unknown;
  productId?: unknown;
  size?: unknown;
  color?: unknown;
  quantity?: unknown;
  artwork?: { front?: unknown; back?: unknown };
  thumbnailUrl?: unknown;
  etsyOrderNumber?: unknown;
  email?: unknown;
  notes?: unknown;
  draftOnly?: unknown;
  shipping?: Record<string, unknown>;
};

const MAX_LINES = 10;

class StudioOrderError extends Error {}

function rawLines(body: StudioOrderBody): StudioLineBody[] {
  if (body.lines === undefined) return [body];
  if (!Array.isArray(body.lines) || body.lines.length === 0) {
    throw new StudioOrderError("Add at least one design to the order");
  }
  if (body.lines.length > MAX_LINES) {
    throw new StudioOrderError(`At most ${MAX_LINES} designs per order`);
  }
  return body.lines as StudioLineBody[];
}

function text(value: unknown, max = MAX_FIELD): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function required(value: unknown, field: string): string {
  const result = text(value);
  if (!result) throw new StudioOrderError(`${field} is required`);
  return result;
}

function parseShipping(raw: Record<string, unknown> | undefined): OrderShippingAddress {
  const shipping = raw ?? {};
  const country = text(shipping.country).toUpperCase();
  if (!COUNTRY_PATTERN.test(country)) {
    throw new StudioOrderError("Country must be a 2-letter code, e.g. US");
  }
  return {
    name: required(shipping.name, "Recipient name"),
    phone: text(shipping.phone) || null,
    line1: required(shipping.line1, "Address line 1"),
    line2: text(shipping.line2) || null,
    city: required(shipping.city, "City"),
    state: text(shipping.state) || null,
    postalCode: required(shipping.postalCode, "Postal code"),
    country,
  };
}

function parseEmail(value: unknown): string {
  const email = text(value).toLowerCase();
  if (!email) return FALLBACK_EMAIL;
  if (!EMAIL_PATTERN.test(email)) throw new StudioOrderError("Invalid email");
  return email;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export async function POST(request: Request) {
  const auth = await requireAdminApi();
  if (auth.response) return auth.response;

  const parsed = await readJsonBody<StudioOrderBody>(request, 64 * 1024);
  if (parsed.response) return parsed.response;
  const body = parsed.data ?? {};

  let etsyOrderNumber: string;
  let shippingAddress: OrderShippingAddress;
  let customerEmail: string;
  let lines: Awaited<ReturnType<typeof priceCheckoutItems>>;
  let labels: string[];
  try {
    etsyOrderNumber = text(body.etsyOrderNumber).replace(/^#/, "");
    if (!ETSY_ORDER_PATTERN.test(etsyOrderNumber)) {
      throw new StudioOrderError("Etsy order # must be letters, digits or dashes");
    }
    shippingAddress = parseShipping(body.shipping);
    customerEmail = parseEmail(body.email);
    const requested = rawLines(body);
    labels = requested.map((line) => text(line.label));
    lines = await priceCheckoutItems(
      requested.map((line) => ({
        productId: line.productId,
        size: line.size,
        color: line.color,
        quantity: line.quantity,
        illustrationMode: "ai",
        artwork: line.artwork,
        thumbnailUrl: line.thumbnailUrl,
      })),
      { allowNonPublic: true }
    );
  } catch (err) {
    if (err instanceof StudioOrderError || err instanceof CheckoutValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("[studio-order] validation failed", errorMessage(err));
    return NextResponse.json({ error: "Could not validate order" }, { status: 500 });
  }

  const draftOnly = body.draftOnly !== false;
  const notes = text(body.notes, MAX_NOTES);
  const items = lines.map((line, index) => {
    const lineNotes = [labels[index], notes].filter(Boolean).join("\n");
    return {
      ...line.order,
      customization: {
        ...line.order.customization,
        artworkSide: line.order.frontArtworkUrl ? ("front" as const) : ("back" as const),
        ...(lineNotes ? { customerNotes: lineNotes } : {}),
      },
    };
  });

  const created = await createManualOrder({
    channel: "etsy",
    externalOrderId: etsyOrderNumber,
    total: 0,
    customerEmail,
    shippingAddress,
    items,
  });
  if (created.duplicate) {
    return NextResponse.json(
      { error: `Etsy order #${etsyOrderNumber} already exists` },
      { status: 409 }
    );
  }
  if (created.error || !created.data) {
    console.error("[studio-order] create failed", created.error);
    return NextResponse.json({ error: "Could not create order" }, { status: 500 });
  }

  const orderId = created.data.id;
  if (customerEmail !== FALLBACK_EMAIL) {
    const customer = await upsertCustomerByEmail({
      email: customerEmail,
      name: shippingAddress.name,
    });
    if (customer.data) await linkOrderCustomer(orderId, customer.data.id);
    else console.error("[studio-order] customer upsert failed", customer.error);
  }
  await addOrderEvent({
    orderId,
    type: "manual_order_created",
    message: `Etsy order #${etsyOrderNumber} entered in Studio`,
    data: {
      etsyOrderNumber,
      draftOnly,
      createdBy: auth.user.email ?? auth.user.id,
      ...(notes ? { notes } : {}),
    },
  });

  const { data: order } = await getOrderById(orderId);
  if (!order) {
    return NextResponse.json({ error: "Order vanished after create" }, { status: 500 });
  }

  const outcome = await fulfillOrder(order);
  const { data: fulfilled } = await getOrderById(orderId);
  const printifyOrderId = fulfilled?.printifyOrderId || null;
  let sentToProduction = false;
  let productionError: string | null = null;

  if (outcome === "submitted" && printifyOrderId) {
    if (draftOnly) {
      await addOrderEvent({
        orderId,
        type: "printify_draft",
        message: "Draft only; approve the order in Printify to print it",
        data: { printifyOrderId },
      });
    } else {
      try {
        await sendPrintifyOrderToProduction(printifyOrderId);
        sentToProduction = true;
        await addOrderEvent({
          orderId,
          type: "printify_sent_to_production",
          message: `Printify order ${printifyOrderId} sent to production`,
          data: { printifyOrderId },
        });
      } catch (err) {
        productionError = errorMessage(err).slice(0, 2000);
        await addOrderEvent({
          orderId,
          type: "printify_send_to_production_failed",
          message: productionError,
          data: { printifyOrderId },
        });
      }
    }
  }

  return NextResponse.json({
    orderId,
    outcome,
    printifyOrderId,
    draftOnly,
    sentToProduction,
    productionError,
    status: fulfilled?.status ?? order.status,
  });
}
