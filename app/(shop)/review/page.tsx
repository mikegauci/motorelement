import type { Metadata } from "next";
import { orderRef } from "@/lib/orders/orderRef";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { ReviewForm } from "@/components/shop/review/ReviewForm";
import { verifyReviewToken } from "@/lib/marketing/orderLinks";
import { loadReviewableOrder, reviewProductLabel } from "@/lib/reviews/orderReview";
import { REVIEW_REWARD_PERCENT_OFF } from "@/lib/stripe/reviewRewardCode";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Review your order | Motor Element",
  robots: { index: false, follow: false },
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

export default async function ReviewPage({ searchParams: pendingSearchParams }: { searchParams: Promise<{ t?: string }> }) {
  const searchParams = await pendingSearchParams;
  const token = verifyReviewToken(searchParams.t);
  if (!token) {
    return (
      <Notice title="Review link expired">
        This review link has expired or is incomplete. If you&apos;d still like to tell us about your order, just
        reply to any of our emails.
      </Notice>
    );
  }

  const loaded = await loadReviewableOrder(token.orderId);
  if (!loaded) {
    return <Notice title="Order not found">We couldn&apos;t find this order. Reply to any of our emails and we&apos;ll help.</Notice>;
  }
  if (loaded.reviewed) {
    return (
      <Notice title="Thanks again">
        You&apos;ve already reviewed this order. We appreciate it. Your thank-you code is in your inbox.
      </Notice>
    );
  }
  if (!loaded.eligible) {
    return (
      <Notice title="Review unavailable">
        This order can&apos;t be reviewed right now. If something went wrong with it, reply to any of our emails and
        we&apos;ll sort it out.
      </Notice>
    );
  }

  const productLabel = reviewProductLabel(loaded.productNames);
  const orderNumber = orderRef(loaded.order);

  return (
    <div className="mx-auto max-w-xl px-6 py-16 md:py-24">
      <p className="font-sub text-xs font-bold uppercase tracking-widest text-ignition">Order {orderNumber}</p>
      <h1 className="mt-2 font-heading text-display text-white">
        {productLabel ? `HOW'S YOUR ${productLabel.toUpperCase()}?` : "HOW DID YOUR ORDER TURN OUT?"}
      </h1>
      <div className="mt-6 flex items-center gap-4 border border-border bg-obsidian p-4">
        {loaded.thumbnailUrl && (
          <Image
            src={loaded.thumbnailUrl}
            alt=""
            width={72}
            height={72}
            className="h-[72px] w-[72px] shrink-0 border border-border object-cover"
          />
        )}
        <p className="text-sm text-muted">
          <span className="text-white">{loaded.productNames.join(", ")}</span>. Tell other drivers what you think. It
          takes a minute.
        </p>
      </div>
      <div className="mt-10">
        <ReviewForm
          token={searchParams.t ?? ""}
          defaultName={loaded.firstName}
          rewardPercentOff={REVIEW_REWARD_PERCENT_OFF}
        />
      </div>
    </div>
  );
}
