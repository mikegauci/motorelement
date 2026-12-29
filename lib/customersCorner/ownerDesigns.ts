import { randomUUID } from "node:crypto";
import { getSessionUser } from "@/lib/auth/admin";
import { sendAdminAlert } from "@/lib/email/sendAdminAlert";
import { captureServerError } from "@/lib/observability/server";
import { orderItemImage } from "@/lib/orders/itemImage";
import { formatCents } from "@/lib/shop/upsells";
import { getStripe, isStripeTestMode, type Stripe } from "@/lib/stripe/client";
import { getCustomerOrdersByEmail } from "@/lib/supabase/queries/orders";
import { getStorefrontProductsByIds } from "@/lib/supabase/queries/products";
import { requireServiceClient } from "@/lib/supabase/storage";
import type { OrderItem } from "@/types/order";
import { carName } from "./brands";
import type { ListingDetails } from "./details";
import { listingFeeCents, listingFeeLabel } from "./fees";
import { feeOrder, feesForItems, getFee, settleFee, stopFee, type FeeRow } from "./listingFees";
import { isListable, listingsForItems, suggestedBrand, takeDownListing, type AdminListing } from "./listings";
import { LISTING_TYPES, listingPath, type ListingType } from "./path";

const TABLE = "customers_corner_fees";
const CHECKOUT_EXPIRY_SECONDS = 31 * 60;
const WAITING = ["awaiting_artwork", "fulfillment_failed"];
const UNIQUE_VIOLATION = "23505";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class OwnerListingError extends Error {}

export interface OwnerDesign {
  itemId: string;
  name: string;
  image: string | null;
  state: "none" | "live" | "waiting" | "taken_down" | "not_listed";
  path: string | null;
  listingId: string | null;
  listedTypes: ListingType[];
  openTypes: ListingType[];
  paid: number;
  suggested: { brand: string; first_name: string };
}

export async function sessionEmail() {
  const user = await getSessionUser().catch(() => null);
  return user?.email?.trim().toLowerCase() ?? null;
}

function designKey(item: OrderItem) {
  return item.illustrationMode === "designer"
    ? item.customization?.customerPhotoUrl ?? item.id
    : item.generatedCarImageId ?? item.frontArtworkUrl ?? item.backArtworkUrl ?? item.id;
}

const countsAsPaid = (fee: FeeRow) => ["paid", "review", "live"].includes(fee.status);

function designState(listing: AdminListing | undefined, fees: FeeRow[]): OwnerDesign["state"] {
  if (listing) return listing.status === "live" ? "live" : "taken_down";
  if (fees.some((fee) => fee.status === "paid" || fee.status === "review")) return "waiting";
  return fees.some((fee) => fee.status === "not_listed") ? "not_listed" : "none";
}

async function ownDesigns(email: string) {
  const { data: orders, error } = await getCustomerOrdersByEmail(email);
  if (!orders) throw new Error(`Corner owner orders: ${error}`);
  const items = orders.flatMap((order) => (order.items ?? []).map((item) => ({ order, item })));
  const ids = items.map(({ item }) => item.id);
  const [listings, fees] = await Promise.all([listingsForItems(ids), feesForItems(ids)]);
  const entries = items
    .map(({ order, item }) => {
      const itemFees = fees.filter((fee) => fee.order_item_id === item.id);
      const listing = listings.find((entry) => entry.order_item_id === item.id);
      const paidOrder = !!item.customization?.listingFee && itemFees.some((fee) => fee.status === "pending" && fee.paid_with === "order");
      const state = paidOrder ? ("waiting" as const) : designState(listing, itemFees);
      return { order, item, listing, fees: itemFees, state };
    })
    .filter(({ order, item, state }) => state !== "none" || (isListable(order, item) && !WAITING.includes(order.status)))
    .sort((a, b) => Number(a.state === "none") - Number(b.state === "none"));
  const seen = new Set<string>();
  return entries.filter(({ item }) => {
    const key = designKey(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

type OwnEntry = Awaited<ReturnType<typeof ownDesigns>>[number];

function openTypes({ order, item, listing, state }: OwnEntry): ListingType[] {
  if (!isListable(order, item) || WAITING.includes(order.status)) return [];
  if (state === "none") return [...LISTING_TYPES];
  return state === "live" && listing ? LISTING_TYPES.filter((type) => !listing.product_types.includes(type)) : [];
}

const paidSoFar = (entry: OwnEntry) => entry.fees.filter(countsAsPaid).reduce((sum, fee) => sum + fee.amount, 0);

export async function ownerDesigns(email: string): Promise<OwnerDesign[]> {
  const entries = await ownDesigns(email);
  const { data: products } = await getStorefrontProductsByIds([...new Set(entries.map(({ item }) => item.productId))]);
  const names = new Map((products ?? []).map((product) => [product.id, product.name]));
  return Promise.all(
    entries.map(async (entry) => {
      const { order, item, listing, state } = entry;
      return {
        itemId: item.id,
        name: listing ? carName(listing) : names.get(item.productId) ?? "Custom design",
        image: orderItemImage(item, products),
        state,
        path: listing?.status === "live" ? listingPath(listing) : null,
        listingId: listing?.id ?? null,
        listedTypes: listing?.product_types ?? [],
        openTypes: openTypes(entry),
        paid: paidSoFar(entry),
        suggested: {
          brand: state === "none" ? await suggestedBrand(item) : "",
          first_name: order.shippingAddress?.name?.trim().split(/\s+/)[0] ?? "",
        },
      };
    })
  );
}

async function clearOpenCheckout(itemId: string) {
  const open = (await feesForItems([itemId])).find((fee) => fee.paid_with === "account" && fee.status === "pending");
  if (!open) return;
  if (open.stripe_session_id) {
    const session = await getStripe().checkout.sessions.retrieve(open.stripe_session_id);
    if (session.status === "complete") throw new OwnerListingError("We already have a payment for this design. Reload the page in a minute.");
    if (session.status === "open") await getStripe().checkout.sessions.expire(session.id);
  }
  await deleteUnpaidFee(open.id);
}

export async function closeListingCheckouts(customerId: string) {
  const { data, error } = await requireServiceClient()
    .from(TABLE)
    .select("stripe_session_id")
    .eq("customer_id", customerId)
    .eq("paid_with", "account")
    .eq("status", "pending");
  if (error) throw new Error(`Open listing checkouts: ${error.message}`);
  for (const { stripe_session_id: sessionId } of data) {
    if (!sessionId) continue;
    const session = await getStripe().checkout.sessions.retrieve(sessionId);
    if (session.status === "open") await getStripe().checkout.sessions.expire(sessionId);
  }
}

export async function deleteUnpaidFee(id: string) {
  const { error } = await requireServiceClient().from(TABLE).delete().eq("id", id).eq("status", "pending");
  if (error) throw new Error(`Listing fee cleanup: ${error.message}`);
}

export async function startListingCheckout(
  email: string,
  itemId: string,
  types: ListingType[],
  details: Omit<ListingDetails, "product_types"> | null,
  origin: string
): Promise<string> {
  const entry = (await ownDesigns(email)).find(({ item }) => item.id === itemId);
  if (!entry) throw new OwnerListingError("This design can't be listed.");
  const available = openTypes(entry);
  if (types.length === 0 || types.some((type) => !available.includes(type))) {
    throw new OwnerListingError("This design can't be listed for that. Reload the page and try again.");
  }
  const { listing } = entry;
  const shown = listing
    ? { brand: listing.brand, model: listing.model, year: listing.year, first_name: listing.first_name, instagram: listing.instagram }
    : details;
  if (!shown) throw new OwnerListingError("Fill in your car's details.");
  await clearOpenCheckout(itemId);

  const amount = listingFeeCents(types, paidSoFar(entry));
  const id = randomUUID();
  const db = requireServiceClient();
  const { error } = await db.from(TABLE).insert({
    id,
    ...shown,
    order_item_id: itemId,
    customer_id: entry.order.customerId,
    product_types: types,
    paid_with: "account",
    amount,
    test_mode: isStripeTestMode(),
  });
  if (error?.code === UNIQUE_VIOLATION) throw new OwnerListingError("A payment for this design is already open. Try again in a moment.");
  if (error) throw new Error(`Listing fee insert: ${error.message}`);

  try {
    const session = await getStripe().checkout.sessions.create(
      {
        mode: "payment",
        customer_email: email,
        line_items: [
          { price_data: { currency: "usd", product_data: { name: listingFeeLabel(types) }, unit_amount: amount }, quantity: 1 },
        ],
        adaptive_pricing: { enabled: false },
        client_reference_id: id,
        success_url: `${origin}/account?listed=1#corner`,
        cancel_url: `${origin}/account#corner`,
        expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_EXPIRY_SECONDS,
        metadata: { cornerFeeId: id },
        payment_intent_data: { description: "Customer's Corner listing", metadata: { cornerFeeId: id } },
      },
      { idempotencyKey: `corner-fee-${id}` }
    );
    if (!session.url) throw new Error("Stripe returned no checkout URL");
    const stored = await db.from(TABLE).update({ stripe_session_id: session.id }).eq("id", id).select("id");
    if (stored.error || stored.data.length === 0) throw new Error(`Listing fee session: ${stored.error?.message ?? "row missing"}`);
    return session.url;
  } catch (failure) {
    await deleteUnpaidFee(id).catch((cleanup) => console.error("[customers-corner] fee cleanup failed", id, cleanup));
    throw failure;
  }
}

export function listingFeeId(source: { metadata?: Stripe.Metadata | null }): string | null {
  const id = source.metadata?.cornerFeeId;
  return id && UUID_PATTERN.test(id) ? id : null;
}

export async function completeListingFee(session: Stripe.Checkout.Session, id: string): Promise<string | null> {
  if (session.payment_status === "unpaid") return null;
  const fee = await getFee(id);
  if (!fee) {
    await captureServerError(new Error("Paid session for unknown listing fee"), "customers_corner", { sessionId: session.id, feeId: id });
    await sendAdminAlert({
      subject: "Paid Stripe session with unknown listing fee",
      lines: [
        ["Stripe session", session.id],
        ["Amount", formatCents(session.amount_total ?? 0)],
        ["Next step", "Refund the payment in Stripe. The design wasn't listed."],
      ],
    });
    return null;
  }
  if (
    fee.paid_with !== "account" ||
    session.id !== fee.stripe_session_id ||
    session.payment_status !== "paid" ||
    session.amount_total !== fee.amount ||
    session.currency !== "usd" ||
    session.livemode === fee.test_mode
  ) {
    throw new Error("Listing fee checkout mismatch");
  }
  const at = new Date().toISOString();
  const { error } = await requireServiceClient()
    .from(TABLE)
    .update({
      status: "paid",
      paid_at: at,
      updated_at: at,
      stripe_payment_id: typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? null,
    })
    .eq("id", id)
    .eq("status", "pending");
  if (error) throw new Error(`Listing fee paid: ${error.message}`);
  return id;
}

export async function publishPaidFee(id: string) {
  await settleFee(id).catch((error) => captureServerError(error, "customers_corner", { step: "settle", feeId: id }));
}

export async function refundListingFee(charge: Stripe.Charge, id: string) {
  const fee = await getFee(id);
  if (!fee) return;
  const refunded = Math.min(fee.amount, Math.max(fee.amount_refunded, charge.amount_refunded));
  const { error } = await requireServiceClient().from(TABLE).update({ amount_refunded: refunded }).eq("id", id).lt("amount_refunded", refunded);
  if (error) throw new Error(`Listing fee refund: ${error.message}`);
  if (refunded >= fee.amount && (fee.status === "paid" || fee.status === "review")) {
    await stopFee({ ...fee, amount_refunded: refunded }, await feeOrder(fee), "The fee was refunded first", { covered: true });
  }
}

export async function takeDownOwnDesign(email: string, listingId: string): Promise<boolean> {
  const own = (await ownDesigns(email)).some(({ listing }) => listing?.id === listingId);
  return own && takeDownListing(listingId, "owner");
}
