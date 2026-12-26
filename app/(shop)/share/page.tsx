import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ShareOrderItem } from "@/components/shop/share/ShareOrderItem";
import { Button } from "@/components/ui/Button";
import { sanitizeBriefImageUrl } from "@/lib/email/safeImageUrl";
import { verifyShareToken } from "@/lib/marketing/orderLinks";
import { shareableItemIds } from "@/lib/sharedDesigns/orderDesigns";
import { canShareDesigns } from "@/lib/sharedDesigns/settings";
import { getOrderById } from "@/lib/supabase/queries/orders";
import { getStorefrontProductsByIds } from "@/lib/supabase/queries/products";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Share your artwork | Motor Element",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-xl px-6 py-24 text-center">
      <h1 className="font-heading text-display text-white">{title}</h1>
      <p className="mt-8 text-muted">{children}</p>
      <Link href="/products" className="mt-8 inline-block">
        <Button variant="outline">Back to the shop</Button>
      </Link>
    </div>
  );
}

export default async function SharePage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t: token } = await searchParams;
  const link = verifyShareToken(token);
  if (!link || !token) {
    return (
      <Notice title="Link expired">
        This link has expired or is incomplete. You can still share your artwork from your account.
      </Notice>
    );
  }
  const { data: order } = (await canShareDesigns()) ? await getOrderById(link.orderId) : { data: null };
  const shareable = order ? await shareableItemIds([order]) : new Set<string>();
  const items = (order?.items ?? []).filter(({ id }) => shareable.has(id));
  if (items.length === 0) {
    return <Notice title="Nothing to share">The artwork from this order can&apos;t be shared right now.</Notice>;
  }
  const { data: products } = await getStorefrontProductsByIds(items.map(({ productId }) => productId));

  return (
    <div className="mx-auto max-w-xl px-6 py-16 md:py-24">
      <h1 className="font-heading text-display text-white">SHOW IT OFF</h1>
      <p className="mt-4 text-white/80">
        Get a link and a picture of your artwork to post or send to friends. Nothing is shared until you choose to.
      </p>
      <ul className="mt-8 space-y-4">
        {items.map((item) => {
          const thumbnail = sanitizeBriefImageUrl(item.customization?.thumbnailUrl);
          const name = products?.find(({ id }) => id === item.productId)?.name ?? "Your design";
          return (
            <li key={item.id} className="flex items-center gap-4 border border-border bg-obsidian p-4">
              {thumbnail && (
                <Image
                  src={thumbnail}
                  alt=""
                  width={96}
                  height={96}
                  unoptimized
                  className="h-24 w-24 shrink-0 border border-border object-cover"
                />
              )}
              <div className="min-w-0">
                <p className="mb-3 text-sm text-white">{name}</p>
                <ShareOrderItem itemId={item.id} itemName={name} access={{ via: "email", token }} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
