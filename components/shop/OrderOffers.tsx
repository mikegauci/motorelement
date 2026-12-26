import { activeOffer, choices, offerToken, savedCard, type ActiveOffer } from "@/lib/offers/server";
import { getStripe } from "@/lib/stripe/client";
import { getOfferSettings } from "@/lib/offers/settingsServer";
import type { Order } from "@/types/order";
import { OfferPanel } from "./OfferPanel";

export async function renderOffer(offer: ActiveOffer) {
  const { order, source, stage, pending } = offer;
  if (pending) {
    const id = pending.stripe_session_id;
    const session = id?.startsWith("cs_") ? await getStripe().checkout.sessions.retrieve(id) : null;
    return (
      <div className="mt-8 text-center">
        {session?.status === "open" && session.url ? (
          <a className="inline-block bg-ignition p-4 text-white" href={session.url}>
            Resume your matching item checkout
          </a>
        ) : (
          <p>We’re checking your additional payment. Look for an email confirmation.</p>
        )}
      </div>
    );
  }
  const [products, card, settings] = await Promise.all([
    choices(offer),
    savedCard(order).catch(() => null),
    getOfferSettings(),
  ]);
  if (!products.length) return null;
  const token = offerToken(order.id, stage);
  const address = order.shippingAddress!;
  return (
    <OfferPanel
      products={products}
      token={token}
      stage={stage}
      terms={source.terms}
      copy={settings[stage]}
      expires={source.expires}
      source={"/api/offers/artwork?token=" + token}
      size={source.item.size}
      color={source.item.color ?? ""}
      country={address.country}
      card={
        card
          ? {
              last4: card.last4,
              destination: [address.line1, address.city, address.postalCode].join(", "),
            }
          : undefined
      }
    />
  );
}

export async function OrderOffers({ order }: { order: Order }) {
  try {
    const offer = (await activeOffer(order, "artwork")) ?? (await activeOffer(order, "confirmation"));
    return offer ? await renderOffer(offer) : null;
  } catch {
    console.warn("[offers] Unable to load recommendations", order.id);
    return null;
  }
}
