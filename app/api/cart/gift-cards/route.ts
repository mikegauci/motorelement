import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonBody } from "@/lib/api/imageInput";
import { enforceRateLimits, ipRule, isSameOriginRequest } from "@/lib/api/rateLimit";
import { CheckoutValidationError, priceCheckoutItems } from "@/lib/checkout/pricing";
import { withSavedOwnerLink } from "@/lib/customersCorner/ownerLink";
import { availableBalance, findGiftCardByCode, giftCardLookupRules } from "@/lib/giftCards/balance";
import { MAX_CARDS_PER_ORDER } from "@/lib/giftCards/cart";
import { closeOpenCheckout } from "@/lib/giftCards/orderPayments";
import { cardProblem, priceGiftCardOrder } from "@/lib/giftCards/quote";
import { giftCardSpendingAccess } from "@/lib/giftCards/sales";
import { readWallet, withWallet, type GiftCardWallet } from "@/lib/giftCards/wallet";
import { withErrorCapture } from "@/lib/observability/server";
import { toShippingCountry } from "@/lib/shop/shipping";
import { requireServiceClient } from "@/lib/supabase/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 128 * 1024;
const WINDOW_SEC = 15 * 60;
const NO_STORE = { "Cache-Control": "no-store" };

const requestSchema = z.object({
  items: z.unknown(),
  shippingMethod: z.enum(["standard", "express"]).default("standard"),
  shippingCountry: z.string().max(2).optional(),
  change: z
    .discriminatedUnion("type", [
      z.object({ type: z.literal("add"), code: z.string().max(100) }),
      z.object({ type: z.literal("remove"), cardId: z.uuid() }),
      z.object({ type: z.literal("discount"), code: z.string().trim().min(1).max(100) }),
      z.object({ type: z.literal("email"), email: z.string().trim().toLowerCase().max(320) }),
      z.object({ type: z.literal("remove-discount") }),
    ])
    .optional(),
});

type Change = NonNullable<z.infer<typeof requestSchema>["change"]>;

function refuse(error: string, status = 400) {
  return NextResponse.json({ error }, { status, headers: NO_STORE });
}

async function currentWallet(): Promise<GiftCardWallet | null> {
  const wallet = await readWallet();
  if (!wallet?.orderId) return wallet;
  const db = requireServiceClient();
  const { data: order, error } = await db
    .from("orders")
    .select("status, paid_at")
    .eq("id", wallet.orderId)
    .maybeSingle();
  if (error) throw new Error(`Gift card order lookup: ${error.message}`);
  if (order?.status === "pending") return wallet;
  if (!order?.paid_at) return { ...wallet, orderId: undefined };
  const { data: cards, error: cardError } = await db
    .from("gift_cards")
    .select("id, balance, held")
    .in("id", wallet.cards);
  if (cardError) throw new Error(`Gift card lookup failed: ${cardError.message}`);
  const left = wallet.cards.filter((id) => cards.some((card) => card.id === id && availableBalance(card) > 0));
  return left.length > 0 ? { cards: left } : null;
}

async function addCard(wallet: GiftCardWallet | null, code: string): Promise<GiftCardWallet | string> {
  const card = await findGiftCardByCode(code);
  if (!card) return "We couldn't find a card with that code. Check it and try again.";
  const cards = wallet?.cards ?? [];
  if (cards.includes(card.id)) return "That card is already added.";
  if (cards.length >= MAX_CARDS_PER_ORDER) return `You can use up to ${MAX_CARDS_PER_ORDER} cards on one order.`;
  const problem = await cardProblem(card, availableBalance(card));
  return problem ?? { ...wallet, cards: [...cards, card.id] };
}

async function applyChange(
  wallet: GiftCardWallet | null,
  change: Change
): Promise<GiftCardWallet | string | null> {
  if (change.type === "add") return addCard(wallet, change.code);
  if (!wallet) return "Add a gift card first.";
  switch (change.type) {
    case "remove": {
      const cards = wallet.cards.filter((id) => id !== change.cardId);
      if (wallet.orderId) await closeOpenCheckout(wallet.orderId, "Gift card removed from the cart");
      return cards.length > 0 ? { ...wallet, cards, orderId: undefined } : null;
    }
    case "discount":
      return { ...wallet, code: change.code.toUpperCase() };
    case "email":
      return z.email().safeParse(change.email).success
        ? { ...wallet, email: change.email }
        : "Enter a valid email.";
    default:
      return { ...wallet, code: null };
  }
}

async function handleGet() {
  if ((await giftCardSpendingAccess()) === "closed") {
    return NextResponse.json({ enabled: false, active: false }, { headers: NO_STORE });
  }
  return NextResponse.json({ enabled: true, active: (await readWallet()) !== null }, { headers: NO_STORE });
}

async function handlePost(request: Request) {
  if (!isSameOriginRequest(request)) return refuse("Forbidden", 403);
  const parsed = await readJsonBody<unknown>(request, MAX_BODY_BYTES);
  if (parsed.response) return parsed.response;
  const input = requestSchema.safeParse(parsed.data);
  if (!input.success) return refuse("Check what you entered and try again.");
  const { items, shippingMethod, change } = input.data;
  const shippingCountry =
    toShippingCountry(input.data.shippingCountry) ??
    toShippingCountry(request.headers.get("x-vercel-ip-country")) ??
    "US";

  const limited = await enforceRateLimits([
    ipRule(request, "cart-gift-cards", 120, WINDOW_SEC),
    ...(change?.type === "add" ? giftCardLookupRules(request) : []),
    ...(change?.type === "discount" || change?.type === "email"
      ? [ipRule(request, "cart-discount", 20, WINDOW_SEC, "Too many tries. Please wait a few minutes.")]
      : []),
  ]);
  if (limited) return limited;
  if ((await giftCardSpendingAccess()) === "closed") return refuse("Gift cards can't be used right now.", 409);

  let lines;
  try {
    lines = await withSavedOwnerLink(await priceCheckoutItems(items));
  } catch (error) {
    if (error instanceof CheckoutValidationError) return refuse(error.message);
    throw error;
  }

  let wallet = await currentWallet();
  if (change) {
    const changed = await applyChange(wallet, change);
    if (typeof changed === "string") return refuse(changed);
    wallet = changed;
  }
  if (!wallet) return withWallet(NextResponse.json({ quote: null }, { headers: NO_STORE }), null);

  const { quote, discountError } = await priceGiftCardOrder(lines, shippingMethod, shippingCountry, wallet);
  if (discountError && (change?.type === "discount" || change?.type === "email")) return refuse(discountError);
  return withWallet(NextResponse.json({ quote }, { headers: NO_STORE }), wallet);
}

export const GET = withErrorCapture("gift_cards", handleGet);
export const POST = withErrorCapture("gift_cards", handlePost);
