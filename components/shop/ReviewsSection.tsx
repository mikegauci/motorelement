import { Star } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Container, containerGutter } from "@/components/ui/Container";
import { SectionWrapper } from "./SectionWrapper";
import { SectionHeading } from "./SectionHeading";
import { getPublishedReviews, type PublicReview } from "@/lib/content/queries";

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

function ReviewCard({ review }: { review: PublicReview }) {
  return (
    <Card className="flex w-[280px] shrink-0 flex-col gap-4 md:w-[340px]">
      <StarRating rating={review.rating} />
      <p className="flex-1 text-sm leading-relaxed text-white/80">
        &ldquo;{review.body}&rdquo;
      </p>
      <div className="flex items-center justify-between border-t border-border pt-4">
        <div>
          <p className="font-sub text-sm font-bold uppercase tracking-widest text-white">
            {review.authorName}
          </p>
          {review.dateLabel && <p className="text-xs text-muted">{review.dateLabel}</p>}
        </div>
        {review.verified && <Badge variant="muted">Verified</Badge>}
      </div>
    </Card>
  );
}

export async function ReviewsSection() {
  const reviews = await getPublishedReviews();
  if (reviews.length === 0) return null;
  const doubled = [...reviews, ...reviews];

  return (
    <SectionWrapper bg="obsidian">
      <Container>
        <SectionHeading eyebrow="VERIFIED REVIEWS" title="WHAT THE COMMUNITY SAYS" />
      </Container>

      <div className="overflow-hidden">
        <div className={`animate-scroll-left flex gap-4 md:gap-6 ${containerGutter}`}>
          {doubled.map((review, i) => (
            <ReviewCard key={`${review.id}-${i}`} review={review} />
          ))}
        </div>
      </div>
    </SectionWrapper>
  );
}
