import type { PricedLine } from "@/lib/checkout/pricing";
import { captureServerError } from "@/lib/observability/server";
import { isStripeTestMode } from "@/lib/stripe/client";
import { getOrderById } from "@/lib/supabase/queries/orders";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { Order, OrderStatus } from "@/types/order";
import type { Tables, TablesUpdate } from "@/types/supabase";
import { ListingArtworkError } from "./artwork";
import type { ListingDetails } from "./details";
import { alertRefundDue, alertReview, sendListedEmails } from "./feeEmails";
import { publishFeeListing, createListing, ListingBusyError, ListingError, listingsForItems } from "./listings";
import type { ListingType } from "./path";
import { getCornerSwitch } from "./settings";
import { unsafeListingText } from "./unsafeText";

export type FeeRow = Tables<"customers_corner_fees">;

const TABLE = "customers_corner_fees";
const MAX_ATTEMPTS = 5;
const UNPAID_DAYS = 45;
const WAITING_STATUSES: OrderStatus[] = ["pending", "expired", "awaiting_artwork", "fulfillment_failed"];
const UNIQUE_VIOLATION = "23505";
const DAY_MS = 24 * 60 * 60 * 1000;

const fees = () => requireServiceClient().from(TABLE);
const now = () => new Date().toISOString();

export async function saveOrderFees(lines: PricedLine[]) {
  const rows = lines.flatMap(({ order, cornerListing }) =>
    order.id && cornerListing && order.customization.listingFee
      ? [
          {
            ...cornerListing,
            order_item_id: order.id,
            paid_with: "order",
            amount: order.customization.listingFee.amount,
            test_mode: isStripeTestMode(),
          },
        ]
      : []
  );
  if (rows.length === 0) return;
  const { error } = await fees().insert(rows);
  if (error) throw new Error(`Listing fee: ${error.message}`);
}

export async function getFee(id: string): Promise<FeeRow | null> {
  const { data, error } = await fees().select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Listing fee: ${error.message}`);
  return data;
}

export async function feesForItems(itemIds: string[]): Promise<FeeRow[]> {
  if (itemIds.length === 0) return [];
  const { data, error } = await fees().select("*").in("order_item_id", itemIds).order("created_at", { ascending: true });
  if (error) throw new Error(`Listing fees: ${error.message}`);
  return data;
}

export async function feeOrder(fee: Pick<FeeRow, "order_item_id">): Promise<Order> {
  const { data, error } = await requireServiceClient().from("order_items").select("order_id").eq("id", fee.order_item_id).single();
  if (error) throw new Error(`Listing fee item: ${error.message}`);
  const { data: order, error: orderError } = await getOrderById(data.order_id);
  if (!order) throw new Error(`Listing fee order: ${orderError}`);
  return order;
}

async function moveFee(fee: FeeRow, from: string[], update: TablesUpdate<"customers_corner_fees">) {
  const query = fees()
    .update({ ...update, updated_at: now() })
    .eq("id", fee.id)
    .in("status", from);
  // A stale publisher cannot return a newer attempt to review. Refunds
  // must still stop whichever attempt is currently running.
  if (update.status === "review") query.eq("attempts", fee.attempts);
  const { data, error } = await query.select("id");
  if (error) throw new Error(`Listing fee: ${error.message}`);
  return data.length > 0;
}

async function claimFee(fee: FeeRow, order: Order): Promise<FeeRow | null> {
  const { data, error } = await fees()
    .update({
      attempts: fee.attempts + 1,
      updated_at: now(),
      customer_id: order.customerId,
      ...(fee.status === "pending" && { status: "paid", paid_at: order.paidAt ?? now() }),
    })
    .eq("id", fee.id)
    .eq("status", fee.status)
    .eq("attempts", fee.attempts)
    .select("*");
  if (error) throw new Error(`Listing fee claim: ${error.message}`);
  return data[0] ?? null;
}

function feeDetails(fee: FeeRow): ListingDetails {
  if (!fee.brand || !fee.model || !fee.first_name) throw new ListingError("The car details are missing.");
  return {
    brand: fee.brand,
    model: fee.model,
    year: fee.year,
    first_name: fee.first_name,
    instagram: fee.instagram,
    product_types: fee.product_types as ListingType[],
  };
}

async function publish(fee: FeeRow) {
  const details = feeDetails(fee);
  const [listing] = await listingsForItems([fee.order_item_id]);
  if (!listing) {
    const created = await createListing(fee.order_item_id, details, { listedBy: "owner", fee });
    return { ...created, brand: details.brand };
  }
  if (listing.status !== "live") throw new ListingError("This design was taken down before the payment arrived.");
  await publishFeeListing(fee, { id: listing.id });
  return listing;
}

async function holdReason(fee: FeeRow, order: Order) {
  if (fee.test_mode && (await getCornerSwitch()).enabled) return "Paid with a Stripe test card, so it can't go in the live shop";
  const unsafe = unsafeListingText(feeDetails(fee));
  if (unsafe) return unsafe;
  const item = order.items?.find(({ id }) => id === fee.order_item_id);
  return (await sameDesignIsListed(order, item?.id ?? "", item?.generatedCarImageId ?? null))
    ? "This customer already has this car artwork in Customer's Corner"
    : null;
}

async function sameDesignIsListed(order: Order, itemId: string, carImageId: string | null) {
  if (!carImageId || !order.customerId) return false;
  const db = requireServiceClient();
  const { data: listings, error } = await db
    .from("customers_corner_listings")
    .select("order_item_id")
    .eq("customer_id", order.customerId)
    .eq("status", "live")
    .neq("order_item_id", itemId);
  if (error) throw new Error(`Corner listings: ${error.message}`);
  if (listings.length === 0) return false;
  const { data: items, error: itemError } = await db
    .from("order_items")
    .select("id")
    .in("id", listings.map((listing) => listing.order_item_id))
    .eq("generated_car_image_id", carImageId);
  if (itemError) throw new Error(`Corner items: ${itemError.message}`);
  return items.length > 0;
}

async function sendToReview(fee: FeeRow, order: Order, reason: string) {
  if (await moveFee(fee, ["paid"], { status: "review", reason })) await alertReview(fee, order, reason);
}

export async function stopFee(fee: FeeRow, order: Order, reason: string, { covered }: { covered: boolean }) {
  if (!(await moveFee(fee, ["paid", "review"], { status: "not_listed", reason }))) return false;
  if (!covered && fee.amount_refunded < fee.amount) await alertRefundDue(fee, order, reason);
  return true;
}

export async function settleFee(id: string): Promise<void> {
  const current = await getFee(id);
  if (!current || !["pending", "paid", "review"].includes(current.status)) return;
  const order = await feeOrder(current);
  const closed = order.status === "cancelled" || order.status === "refunded";
  if (current.status === "review" && !closed) return;
  const fee = await claimFee(current, order);
  if (!fee) return;
  if (closed) {
    await stopFee(fee, order, "The order was cancelled or refunded first", { covered: fee.paid_with === "order" });
    return;
  }
  if (fee.amount_refunded >= fee.amount) {
    await stopFee(fee, order, "The fee was refunded first", { covered: true });
    return;
  }
  if (WAITING_STATUSES.includes(order.status)) return;
  try {
    const reason = await holdReason(fee, order);
    if (reason) return await sendToReview(fee, order, reason);
    const listing = await publish(fee);
    await sendListedEmails(fee, order, listing);
  } catch (error) {
    const badPicture = error instanceof ListingArtworkError;
    if (error instanceof ListingError && !(error instanceof ListingBusyError)) return await sendToReview(fee, order, error.message);
    if (!badPicture) await captureServerError(error, "customers_corner", { step: "publish", feeId: fee.id });
    if (fee.attempts < MAX_ATTEMPTS) return;
    await sendToReview(fee, order, badPicture ? error.message : "The design couldn't be published after several tries");
  }
}

async function settleDue(orderId?: string) {
  const { data, error } = await requireServiceClient().rpc("due_corner_fees", orderId ? { p_order_id: orderId } : {});
  if (error) throw new Error(`Due listing fees: ${error.message}`);
  for (const id of data) {
    await settleFee(id).catch((failure) => captureServerError(failure, "customers_corner", { step: "settle", feeId: id }));
  }
  return data.length;
}

async function flagLostFees(orderId: string) {
  const { data: order, error: orderError } = await getOrderById(orderId);
  if (!order) throw new Error(`Listing fee order: ${orderError}`);
  const items = (order.items ?? []).filter(({ customization }) => customization?.listingFee);
  if (!order.paidAt || items.length === 0) return;
  const known = new Set(
    (await feesForItems(items.map(({ id }) => id))).filter((fee) => fee.paid_with === "order").map((fee) => fee.order_item_id)
  );
  const lost = items.filter(({ id }) => !known.has(id));
  if (lost.length === 0) return;
  const closed = order.status === "cancelled" || order.status === "refunded";
  for (const { id, customization } of lost) {
    const { error } = await fees().insert({
      order_item_id: id,
      paid_with: "order",
      product_types: customization!.listingFee!.types,
      amount: customization!.listingFee!.amount,
      test_mode: isStripeTestMode(),
      status: "not_listed",
      reason: "The listing details were deleted before the payment arrived",
      paid_at: order.paidAt,
      refund_due: !closed,
    });
    if (error && error.code !== UNIQUE_VIOLATION) throw new Error(`Lost listing fee: ${error.message}`);
  }
}

export async function alertDueRefunds(): Promise<number> {
  const { data, error } = await fees().select("*").eq("refund_due", true).limit(20);
  if (error) throw new Error(`Listing fee refunds: ${error.message}`);
  for (const fee of data) {
    if (fee.amount_refunded < fee.amount && !(await alertRefundDue(fee, await feeOrder(fee), fee.reason ?? ""))) continue;
    const { error: clearError } = await fees().update({ refund_due: false }).eq("id", fee.id);
    if (clearError) throw new Error(`Listing fee refund: ${clearError.message}`);
  }
  return data.length;
}

export async function settleOrderFees(orderId: string): Promise<void> {
  try {
    await settleDue(orderId);
    await flagLostFees(orderId);
    await alertDueRefunds();
  } catch (error) {
    console.error("[customers-corner] fee settling failed", orderId, error);
    await captureServerError(error, "customers_corner", { step: "settle_order", orderId });
  }
}

export async function sweepListingFees() {
  const { error } = await fees()
    .delete()
    .eq("status", "pending")
    .lt("created_at", new Date(Date.now() - UNPAID_DAYS * DAY_MS).toISOString());
  if (error) throw new Error(`Listing fee cleanup: ${error.message}`);
  return { feesChecked: await settleDue(), refundsDue: await alertDueRefunds() };
}

export async function listFeesInReview(): Promise<FeeRow[]> {
  const { data, error } = await fees().select("*").eq("status", "review").order("paid_at", { ascending: true }).limit(100);
  if (error) throw new Error(error.message);
  return data;
}

export async function feeTotals(): Promise<{ paid_with: string; fees: number; amount: number }[]> {
  const { data, error } = await requireServiceClient().rpc("corner_fee_totals");
  if (error) throw new Error(error.message);
  return data;
}

export async function approveFee(id: string, details: Omit<ListingDetails, "product_types">) {
  const fee = await getFee(id);
  if (fee?.status !== "review") throw new ListingError("This design was already dealt with.");
  if (fee.amount_refunded >= fee.amount) throw new ListingError("This fee was refunded.");
  if (fee.test_mode && (await getCornerSwitch()).enabled) {
    throw new ListingError("This was paid with a Stripe test card, so it can't go in the live shop.");
  }
  const order = await feeOrder(fee);
  // Claim the review before publishing. The normal paid-fee sweep can recover
  // the corrected details if this process stops before publication completes.
  const { data: corrected, error } = await fees()
    .update({ ...details, status: "paid", attempts: fee.attempts + 1, updated_at: now() })
    .eq("id", id)
    .eq("status", "review")
    .eq("attempts", fee.attempts)
    .eq("amount_refunded", fee.amount_refunded)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(`Listing fee approval: ${error.message}`);
  if (!corrected) throw new ListingError("This design was already dealt with.");
  let listing;
  try {
    listing = await publish(corrected);
  } catch (error) {
    await moveFee(corrected, ["paid"], { status: "review" });
    throw error;
  }
  await sendListedEmails(corrected, order, listing);
  return listing.id;
}

export async function rejectFee(id: string) {
  const fee = await getFee(id);
  if (fee?.status !== "review") throw new ListingError("This design was already dealt with.");
  const order = await feeOrder(fee);
  const reason = "Turned down by staff";
  if (!(await moveFee(fee, ["review"], { status: "not_listed", reason }))) {
    throw new ListingError("This design was already dealt with.");
  }
  if (fee.amount_refunded < fee.amount) await alertRefundDue(fee, order, reason);
}
