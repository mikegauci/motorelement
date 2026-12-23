import Image from "next/image";
import { Star } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Container } from "@/components/ui/Container";
import { SectionWrapper } from "./SectionWrapper";
import { SectionHeading } from "./SectionHeading";
import { SwipeableMarquee } from "./SwipeableMarquee";
import { getPublishedReviews, type PublicReview } from "@/lib/content/queries";
import { getStoreRatingTotal, type RatingTotal } from "@/lib/seo/productReviews";

function StarRating({ rating }: { rating: number }) {
  return (
    <div className="flex gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          size={16}
          className={i < rating ? "fill-ignition text-ignition" : "text-border"}
        />
      ))}
    </div>
  );
}

function ReviewCard({ review, compact = false }: { review: PublicReview; compact?: boolean }) {
  return (
    <Card className="flex w-[280px] shrink-0 flex-col gap-4 md:w-[340px]">
      <StarRating rating={review.rating} />
      <p className={`flex-1 text-sm leading-relaxed text-white/80 ${compact ? "line-clamp-5" : ""}`}>
        &ldquo;{review.body}&rdquo;
      </p>
      <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
        <div className="flex min-w-0 items-center gap-3">
          {review.photoUrl && (
            <a
              href={review.photoUrl}
              target="_blank"
              rel="noreferrer"
              className="shrink-0"
              aria-label={`Open photo from ${review.authorName}`}
            >
              <Image
                src={review.photoUrl}
                alt={`Photo from ${review.authorName}`}
                width={40}
                height={40}
                sizes="40px"
                className="h-10 w-10 border border-border object-cover"
              />
            </a>
          )}
          <div className="min-w-0">
          <p className="font-sub text-sm font-bold uppercase tracking-widest text-white">
            {review.authorName}
          </p>
          {review.dateLabel && <p className="text-xs text-muted">{review.dateLabel}</p>}
          </div>
        </div>
        {review.verified && <Badge variant="muted">Verified</Badge>}
      </div>
      {review.incentivised && (
        <p className="-mt-2 text-[11px] leading-snug text-muted">Received a discount code for reviewing</p>
      )}
    </Card>
  );
}

const SECONDS_PER_CARD = 6;
const MIN_CARDS_PER_ROW = 4;
const MIN_REVIEWS_PER_ROW = 3;
const ROW_SPEEDS = [1, 1.18, 0.9];

function splitIntoRows(reviews: PublicReview[], rowCount: number): PublicReview[][] {
  const count = Math.max(1, Math.min(rowCount, Math.floor(reviews.length / MIN_REVIEWS_PER_ROW)));
  const rows: PublicReview[][] = Array.from({ length: count }, () => []);
  reviews.forEach((review, index) => rows[index % count].push(review));
  return rows;
}

function fillRow(reviews: PublicReview[]): PublicReview[] {
  const filled = [...reviews];
  while (filled.length < MIN_CARDS_PER_ROW) filled.push(...reviews);
  return filled;
}

function MarqueeRow({ reviews, index, compact }: { reviews: PublicReview[]; index: number; compact: boolean }) {
  const cards = fillRow(reviews);
  const duration = cards.length * SECONDS_PER_CARD * ROW_SPEEDS[index % ROW_SPEEDS.length];
  return (
    <SwipeableMarquee direction={index % 2 === 0 ? "left" : "right"} durationSeconds={duration}>
      {[...cards, ...cards].map((review, i) => (
        <ReviewCard key={`${review.id}-${i}`} review={review} compact={compact} />
      ))}
    </SwipeableMarquee>
  );
}

function MarqueeRows({ reviews, rowCount, className }: { reviews: PublicReview[]; rowCount: number; className?: string }) {
  const rows = splitIntoRows(reviews, rowCount);
  return (
    <div className={`flex flex-col gap-4 md:gap-6 ${className ?? ""}`}>
      {rows.map((row, index) => (
        <MarqueeRow key={index} reviews={row} index={index} compact={rows.length > 1} />
      ))}
    </div>
  );
}

function ratingSummary(rating: RatingTotal | null, reviews: PublicReview[]): string {
  const value = rating?.ratingValue ?? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;
  const count = rating?.ratingCount ?? reviews.length;
  const noun = rating ? "rating" : "review";
  const shown = rating && !Number.isInteger(value) ? String(value) : value.toFixed(1);
  return `★ ${shown} average from ${count.toLocaleString("en-US")} ${noun}${count === 1 ? "" : "s"}`;
}

export async function ReviewsSection({
  rows = 1,
  id,
  reviews: givenReviews,
  rating: givenRating,
}: {
  rows?: number;
  id?: string;
  reviews?: PublicReview[];
  rating?: RatingTotal | null;
}) {
  const [reviews, rating] = await Promise.all([
    givenReviews ?? getPublishedReviews(),
    givenRating !== undefined ? givenRating : getStoreRatingTotal(),
  ]);
  if (reviews.length === 0) return null;
  const mobileRows = Math.min(rows, 2);

  return (
    <SectionWrapper bg="obsidian" id={id}>
      <Container>
        <SectionHeading eyebrow="CUSTOMER REVIEWS" title="WHAT THE COMMUNITY SAYS" subtitle={ratingSummary(rating, reviews)} />
      </Container>

      {mobileRows === rows ? (
        <MarqueeRows reviews={reviews} rowCount={rows} />
      ) : (
        <>
          <MarqueeRows reviews={reviews} rowCount={mobileRows} className="md:hidden" />
          <MarqueeRows reviews={reviews} rowCount={rows} className="hidden md:flex" />
        </>
      )}
    </SectionWrapper>
  );
}
