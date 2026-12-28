import { verifiedBuyer } from "@/lib/offers/server";
import { issueTerms } from "@/lib/offers/rules";
import { getOfferSettings } from "@/lib/offers/settingsServer";
import { after, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getStripe, Stripe } from "@/lib/stripe/client";
import {
  CHECKOUT_EXPIRY_MINUTES,
  GIFT_CARD_CHECKOUT_EXPIRY_MINUTES,
  createCheckoutSession,
} from "@/lib/stripe/helpers";
import {
  CheckoutValidationError,
  atListPrice,
  dropStockMessage,
  lineSavingsCents,
  orderTotal,
  priceCheckoutItems,
  usesOwnerLink,
  type PricedLine,
} from "@/lib/checkout/pricing";
import {
  SAVED_CODE_COOKIE,
  codeSavesMore,
  normalizeSavedCode,
} from "@/lib/conversion/savedCode";
import { findSavedPromotion, type SavedPromotion } from "@/lib/stripe/savedCode";
import { GiftCardError } from "@/lib/giftCards/balance";
import {
  closeOpenCheckout,
  holdOrderGiftCards,
  releaseOrderGiftCards,
} from "@/lib/giftCards/orderPayments";
import { priceGiftCardOrder, type PricedGiftCardOrder } from "@/lib/giftCards/quote";
import { giftCardSpendingAccess } from "@/lib/giftCards/sales";
import { creatorIdForPromotion } from "@/lib/creators/creators";
import { referralCodeEmail } from "@/lib/referrals/offers";
import { readWallet, withWallet, type GiftCardWallet } from "@/lib/giftCards/wallet";
import { claimDropStock } from "@/lib/supabase/queries/drops";
import { DROP_CHECKOUT_EXPIRY_MINUTES } from "@/lib/drops/phase";
import {
  createPendingOrder,
  setOrderStripeSession,
  updateOrderStatus,
} from "@/lib/supabase/queries/orders";
import {
  enforceRateLimits,
  ipRule,
  isSameOriginRequest,
} from "@/lib/api/rateLimit";
import { saveOrderFees } from "@/lib/customersCorner/listingFees";
import { withSavedOwnerLink } from "@/lib/customersCorner/ownerLink";
import { carForCheckout } from "@/lib/cars/promoted";
import { readJsonBody } from "@/lib/api/imageInput";
import { noteSharedDesignsOnOrder } from "@/lib/sharedDesigns/designs";
import { captureServerError, validAnalyticsId, withErrorCapture } from "@/lib/observability/server";
import { wallArtBlockedCountries } from "@/lib/shop/wallArt";
import {
  EXPRESS_SHIPPING_COUNTRY,
  isExpressEligible,
  isShippingMethod,
  shippingCents,
  toShippingCountry,
  type ShippingCountry,
  type ShippingMethod,
} from "@/lib/shop/shipping";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 128 * 1024;
const RATE_LIMIT = 20;
const RATE_WINDOW_SEC = 15 * 60;

interface SavedCodeDecision {
  lines: PricedLine[];
  promotion: SavedPromotion | null;
  clearCookie: boolean;
  friendEmail?: string | null;
  creatorId?: string | null;
}

async function applySavedCode(lines: PricedLine[]): Promise<SavedCodeDecision> {
  const stored = (await cookies()).get(SAVED_CODE_COOKIE)?.value;
  if (!stored) return { lines, promotion: null, clearCookie: false };
  const code = normalizeSavedCode(stored);
  if (!code) return { lines, promotion: null, clearCookie: true };

  let promotion: SavedPromotion | null;
  let friendEmail: string | null = null;
  let creatorId: string | null = null;
  try {
    promotion = await findSavedPromotion(code);
    if (promotion?.referral) {
      friendEmail = await referralCodeEmail(promotion.id);
      if (!friendEmail) promotion = null;
    }
    if (promotion?.creator) creatorId = await creatorIdForPromotion(promotion.id);
  } catch (err) {
    await captureServerError(err, "checkout", { step: "saved_code_lookup" });
    return { lines, promotion: null, clearCookie: false };
  }
  if (!promotion) return { lines, promotion: null, clearCookie: true };

  const savings = lineSavingsCents(lines);
  const useCode = codeSavesMore({
    savingsCents: savings,
    discountedSubtotalCents: orderTotal(lines),
    percentOff: promotion.percentOff,
  });
  if (!useCode) return { lines, promotion: null, clearCookie: false, creatorId };
  return {
    lines: savings > 0 ? atListPrice(lines) : lines,
    promotion,
    clearCookie: false,
    friendEmail,
    creatorId,
  };
}

function withSavedCodeCookie(response: NextResponse, clear: boolean) {
  if (clear) response.cookies.delete(SAVED_CODE_COOKIE);
  return response;
}

interface GiftCardCheckout {
  order: PricedGiftCardOrder;
  wallet: GiftCardWallet;
}

function giftCardProblem(error: string, wallet: GiftCardWallet) {
  return withWallet(NextResponse.json({ error, code: "GIFT_CARD_CHANGED" }, { status: 409 }), wallet);
}

async function startGiftCardCheckout(
  lines: PricedLine[],
  shippingMethod: ShippingMethod,
  shippingCountry: ShippingCountry,
  expectedTotal: unknown
): Promise<GiftCardCheckout | NextResponse | null> {
  const requested = expectedTotal !== undefined;
  const stored = await readWallet();
  if (!stored && !requested) return null;
  if ((await giftCardSpendingAccess()) === "closed") {
    if (!requested) return null;
    return NextResponse.json(
      {
        error: "Gift cards can't be used right now. Your balance is safe. Review the new total and try again.",
        code: "GIFT_CARD_CHANGED",
      },
      { status: 409 }
    );
  }
  if (!stored) {
    return NextResponse.json(
      { error: "Your gift card is no longer in the cart. Add it again.", code: "GIFT_CARD_CHANGED" },
      { status: 409 }
    );
  }
  const wallet: GiftCardWallet = { ...stored, orderId: undefined };
  if (stored.orderId) await closeOpenCheckout(stored.orderId, "Replaced by a new checkout");
  if (!requested) return giftCardProblem("Your gift card is still loading. Please try again.", wallet);

  const order = await priceGiftCardOrder(lines, shippingMethod, shippingCountry, wallet);
  if (order.plan.amount === 0) {
    return giftCardProblem("Your gift card has no balance to use. Remove it to continue.", wallet);
  }
  if (order.plan.due !== expectedTotal) {
    return giftCardProblem("Your total has changed. Check it, then try again.", wallet);
  }
  return { order, wallet };
}

function giftCardSession({ plan, quote }: PricedGiftCardOrder) {
  return {
    offItems: plan.onItems + (quote.discount?.amount ?? 0),
    shipping: quote.shipping - plan.onShipping,
    label: quote.discount ? `Gift card + ${quote.discount.code}` : "Gift card",
    email: quote.email,
  };
}

const HOLD_MESSAGES: Record<string, string> = {
  code_used_up: "That discount code has already been used.",
  not_first_order: "That code is only for a first order, and this email has another order.",
};

async function closeFailedOrder(orderId: string, usesGiftCard: boolean) {
  if (usesGiftCard) await releaseOrderGiftCards(orderId);
  await updateOrderStatus(orderId, "cancelled");
}

async function handleCheckout(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const limited = await enforceRateLimits([
    ipRule(
      request,
      "checkout",
      RATE_LIMIT,
      RATE_WINDOW_SEC,
      "Too many checkout attempts. Please try again later."
    ),
  ]);
  if (limited) return limited;

  const parsed = await readJsonBody<{
    items?: unknown;
    marketingOptIn?: unknown;
    shippingMethod?: unknown;
    shippingCountry?: unknown;
    analyticsId?: unknown;
    car?: unknown;
    sharedDesign?: unknown;
    ownSharedDesigns?: unknown;
    giftCardTotal?: unknown;
  }>(request, MAX_BODY_BYTES);
  if (parsed.response) return parsed.response;

  let pricedLines;
  try {
    pricedLines = await withSavedOwnerLink(await priceCheckoutItems(parsed.data?.items));
  } catch (err) {
    if (err instanceof CheckoutValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("[checkout] Pricing failed:", err instanceof Error ? err.message : err);
    await captureServerError(err, "checkout", { step: "pricing" });
    return NextResponse.json(
      { error: "Could not price your cart. Please try again." },
      { status: 502 }
    );
  }

  const requestedShipping = parsed.data?.shippingMethod ?? "standard";
  if (!isShippingMethod(requestedShipping)) {
    return NextResponse.json({ error: "Invalid shipping method" }, { status: 400 });
  }
  const shippingMethod: ShippingMethod = requestedShipping;
  const shippingCountry = toShippingCountry(parsed.data?.shippingCountry);
  if (!shippingCountry) {
    return NextResponse.json(
      { error: "Choose a shipping country. Refresh the page if you don't see the option." },
      { status: 400 }
    );
  }
  const productTypes = pricedLines.map((line) => line.product.type);
  if (wallArtBlockedCountries(productTypes).includes(shippingCountry)) {
    return NextResponse.json(
      { error: "An item in your cart can't ship to that country." },
      { status: 400 }
    );
  }
  if (shippingMethod === "express" && shippingCountry !== EXPRESS_SHIPPING_COUNTRY) {
    return NextResponse.json(
      { error: "Express shipping is only available to US addresses." },
      { status: 400 }
    );
  }
  if (
    shippingMethod === "express" &&
    !isExpressEligible(productTypes)
  ) {
    return NextResponse.json(
      { error: "Express shipping is only available when every item is a t-shirt." },
      { status: 400 }
    );
  }
  const amountShipping = shippingCents(shippingMethod, shippingCountry);
  let giftCards: GiftCardCheckout | NextResponse | null;
  try {
    giftCards = await startGiftCardCheckout(
      pricedLines,
      shippingMethod,
      shippingCountry,
      parsed.data?.giftCardTotal
    );
  } catch (err) {
    console.error("[checkout] Gift card pricing failed:", err instanceof Error ? err.message : err);
    await captureServerError(err, "gift_cards", { step: "checkout_pricing" });
    return NextResponse.json(
      { error: "Could not check your gift card. Please try again." },
      { status: 502 }
    );
  }
  if (giftCards instanceof NextResponse) return giftCards;
  const savedCode: SavedCodeDecision = giftCards
    ? { lines: giftCards.order.lines, promotion: null, clearCookie: false, creatorId: giftCards.order.creatorId }
    : await applySavedCode(pricedLines);
  const { lines, promotion, friendEmail, creatorId } = savedCode;

  const { data: order, error: orderError } = await createPendingOrder({
    total: orderTotal(lines) + amountShipping,
    channel: "web",
    marketingOptIn: parsed.data?.marketingOptIn === true,
    offerTerms: issueTerms(null, "confirmation", (await getOfferSettings()).confirmation),
    shippingMethod,
    amountShipping,
    creatorId,
    items: lines.map((line) => line.order),
    ...(giftCards && { customerEmail: giftCards.order.quote.email }),
  });
  if (!order) {
    console.error("[checkout] Pending order insert failed:", orderError);
    await captureServerError(orderError, "checkout", { step: "pending_order" });
    return NextResponse.json({ error: "Checkout failed" }, { status: 500 });
  }

  try {
    await saveOrderFees(lines);
  } catch (err) {
    await updateOrderStatus(order.id, "cancelled");
    await captureServerError(err, "customers_corner", { step: "checkout", orderId: order.id });
    return NextResponse.json({ error: "Checkout failed" }, { status: 500 });
  }

  if (lines.some((line) => line.drop?.stockCap != null)) {
    const { data: overCap, error: claimError } = await claimDropStock(order.id);
    if (!overCap || overCap.length > 0) {
      await updateOrderStatus(order.id, "cancelled");
      if (!overCap) {
        console.error("[checkout] Drop stock claim failed:", claimError);
        await captureServerError(claimError, "checkout", { step: "drop_stock", orderId: order.id });
        return NextResponse.json({ error: "Checkout failed" }, { status: 500 });
      }
      const first = overCap[0];
      const name =
        lines.find((line) => line.product.id === first.productId)?.product.name ?? "This drop";
      const left = Math.max(
        0,
        first.stockCap -
          (first.taken -
            lines
              .filter((line) => line.product.id === first.productId)
              .reduce((sum, line) => sum + line.order.quantity, 0))
      );
      return NextResponse.json({ error: dropStockMessage(name, left) }, { status: 409 });
    }
  }

  if (giftCards) {
    const { plan, cardIds, quote, promotion: giftCardPromotion } = giftCards.order;
    try {
      await holdOrderGiftCards({
        orderId: order.id,
        cardIds,
        amount: plan.amount,
        discount: quote.discount?.amount ?? 0,
        promotion: giftCardPromotion,
      });
    } catch (err) {
      await updateOrderStatus(order.id, "cancelled");
      if (err instanceof GiftCardError) {
        return giftCardProblem(
          HOLD_MESSAGES[err.code] ?? "Your gift card balance has changed. Check the total, then try again.",
          giftCards.wallet
        );
      }
      await captureServerError(err, "gift_cards", { step: "hold", orderId: order.id });
      return NextResponse.json({ error: "Checkout failed" }, { status: 500 });
    }
  }

  const origin = request.headers.get("origin") ?? new URL(request.url).origin;
  let openSessionId: string | null = null;

  try {
    const hasDrop = lines.some((line) => line.drop);
    const hasListing = lines.some((line) => line.order.customization.listing);
    const buyer = hasDrop ? null : await verifiedBuyer().catch(() => null);
    const session = await createCheckoutSession({
      orderId: order.id,
      lines,
      shippingMethod,
      shippingCountry,
      origin,
      expiresInMinutes: hasDrop
        ? DROP_CHECKOUT_EXPIRY_MINUTES
        : giftCards
          ? GIFT_CARD_CHECKOUT_EXPIRY_MINUTES
          : CHECKOUT_EXPIRY_MINUTES,
      recovery: !hasDrop && !hasListing && !giftCards,
      buyer: friendEmail && buyer?.email.toLowerCase() !== friendEmail ? null : buyer,
      customerEmail: friendEmail,
      codeEntry: !creatorId && !usesOwnerLink(lines),
      analyticsId: validAnalyticsId(parsed.data?.analyticsId),
      car: await carForCheckout(parsed.data?.car),
      ...(promotion && { promotionCodeId: promotion.id }),
      ...(giftCards && { giftCard: giftCardSession(giftCards.order) }),
    });
    openSessionId = session.id;

    const { error: sessionError } = await setOrderStripeSession(order.id, session.id);
    if (sessionError) {
      console.error("[checkout] Failed to store session id:", sessionError);
      await captureServerError(sessionError, "checkout", { step: "store_session", orderId: order.id });
      if (giftCards) throw new Error("Gift card session was not stored");
    }

    const { sharedDesign, ownSharedDesigns } = parsed.data ?? {};
    if (sharedDesign || ownSharedDesigns) {
      after(() => noteSharedDesignsOnOrder(order.id, sharedDesign, ownSharedDesigns));
    }

    const started = NextResponse.json({ url: session.url, orderId: order.id });
    return giftCards
      ? withWallet(started, { ...giftCards.wallet, orderId: order.id })
      : withSavedCodeCookie(started, savedCode.clearCookie);
  } catch (err) {
    if (giftCards && openSessionId) {
      await getStripe()
        .checkout.sessions.expire(openSessionId)
        .catch((failure) => captureServerError(failure, "gift_cards", { step: "expire", orderId: order.id }));
    }
    await closeFailedOrder(order.id, giftCards !== null).catch((failure) =>
      captureServerError(failure, "gift_cards", { step: "release", orderId: order.id })
    );
    if (promotion && err instanceof Stripe.errors.StripeInvalidRequestError) {
      console.warn("[checkout] Saved code rejected by Stripe:", err.message);
      return withSavedCodeCookie(
        NextResponse.json(
          { error: "Your saved code could no longer be applied. Please try checkout again." },
          { status: 409 }
        ),
        true
      );
    }
    console.error("[checkout] Stripe session failed:", err instanceof Error ? err.message : err);
    await captureServerError(err, "checkout", { step: "stripe_session", orderId: order.id });
    return NextResponse.json({ error: "Checkout failed" }, { status: 500 });
  }
}

export const POST = withErrorCapture("checkout", handleCheckout);
