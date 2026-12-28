import { cookies } from "next/headers";
import type { PricedLine } from "@/lib/checkout/pricing";
import { discountedPrice } from "@/lib/offers/settings";
import { captureServerError } from "@/lib/observability/server";
import { requireServiceClient } from "@/lib/supabase/storage";
import { cornerAccess } from "./settings";
import { normaliseLinkCode, OWNER_LINK_COOKIE, OWNER_LINK_PERCENT } from "./terms";

interface OwnerLink {
  code: string;
  listingId: string;
  customerId: string | null;
  firstName: string;
  brand: string;
  slug: string;
}

export async function findOwnerLink(input: unknown): Promise<OwnerLink | null> {
  const code = normaliseLinkCode(input);
  if (!code || (await cornerAccess()) === "closed") return null;
  const { data, error } = await requireServiceClient()
    .from("customers_corner_listings")
    .select("id,customer_id,first_name,brand,slug")
    .eq("link_code", code)
    .eq("status", "live")
    .maybeSingle();
  if (error) throw new Error(`Owner link: ${error.message}`);
  return (
    data && {
      code,
      listingId: data.id,
      customerId: data.customer_id,
      firstName: data.first_name,
      brand: data.brand,
      slug: data.slug,
    }
  );
}

export async function savedOwnerLink(): Promise<OwnerLink | null> {
  const stored = (await cookies()).get(OWNER_LINK_COOKIE)?.value;
  return stored ? findOwnerLink(stored) : null;
}

export async function linkedSlugs(link: OwnerLink, slugs: string[]): Promise<string[]> {
  if (slugs.length === 0) return [];
  const { data, error } = await requireServiceClient()
    .from("customers_corner_listings")
    .select("id,slug,customer_id")
    .in("slug", slugs)
    .eq("status", "live");
  if (error) throw new Error(`Owner link designs: ${error.message}`);
  return data.filter((row) => coversDesign(link, { id: row.id, customerId: row.customer_id })).map(({ slug }) => slug);
}

function coversDesign(link: OwnerLink, design: { id: string; customerId: string | null }) {
  return design.id === link.listingId || (link.customerId !== null && design.customerId === link.customerId);
}

function applyOwnerLink(lines: PricedLine[], link: OwnerLink | null): PricedLine[] {
  if (!link) return lines;
  return lines.map((line) => {
    if (!line.design || !coversDesign(link, line.design)) return line;
    const { price, customization } = line.order;
    return {
      ...line,
      order: {
        ...line.order,
        price: discountedPrice(price, OWNER_LINK_PERCENT),
        customization: { ...customization, ownerLinkPercent: OWNER_LINK_PERCENT, listPrice: price },
      },
    };
  });
}

export async function withSavedOwnerLink(lines: PricedLine[]): Promise<PricedLine[]> {
  if (!lines.some(({ design }) => design)) return lines;
  const link = await savedOwnerLink().catch(async (error) => {
    await captureServerError(error, "customers_corner", { step: "owner_link" });
    return null;
  });
  return applyOwnerLink(lines, link);
}
