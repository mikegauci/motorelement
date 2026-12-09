"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Star, Trash2 } from "lucide-react";
import {
  deleteReviewAction,
  reorderReviewsAction,
  saveReviewAction,
  setReviewPublishedAction,
} from "@/app/(admin)/admin/content/actions";
import type { AdminReview } from "@/lib/supabase/queries/content";
import { Modal } from "@/components/admin/ui/Modal";
import { ConfirmDialog } from "@/components/admin/ui/ConfirmDialog";
import { StatusBadge } from "@/components/admin/ui/StatusBadge";
import { buttonClass, inputClass, labelClass } from "@/components/admin/ui/classes";
import { useAdminAction } from "@/components/admin/ui/useAdminAction";
import { MoveButtons, TextInput, Toggle, moveItem } from "./fields";

interface ReviewDraft {
  id?: string;
  authorName: string;
  rating: number;
  body: string;
  dateLabel: string;
  verified: boolean;
  published: boolean;
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className="flex gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {Array.from({ length: 5 }).map((_, index) => (
        <Star
          key={index}
          size={14}
          aria-hidden
          className={index < rating ? "fill-ignition text-ignition" : "text-border"}
        />
      ))}
    </span>
  );
}

export function ReviewsManager({ reviews }: { reviews: AdminReview[] }) {
  const router = useRouter();
  const refresh = () => router.refresh();
  const [draft, setDraft] = useState<ReviewDraft | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AdminReview | null>(null);

  const save = useAdminAction(saveReviewAction, {
    onSuccess: () => {
      setDraft(null);
      refresh();
    },
  });
  const publish = useAdminAction(setReviewPublishedAction, { onSuccess: refresh });
  const reorder = useAdminAction(reorderReviewsAction, { onSuccess: refresh });
  const remove = useAdminAction(deleteReviewAction, {
    onSuccess: () => {
      setPendingDelete(null);
      refresh();
    },
  });
  const busy = publish.pending || reorder.pending;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <button
          type="button"
          onClick={() =>
            setDraft({ authorName: "", rating: 5, body: "", dateLabel: "", verified: true, published: true })
          }
          className={buttonClass.primary}
        >
          <Plus className="h-4 w-4" aria-hidden />
          Add review
        </button>
      </div>

      {reviews.length === 0 ? (
        <div className="border border-dashed border-border px-6 py-12 text-center font-body text-sm text-muted">
          No reviews yet. The homepage reviews section is hidden until one is published.
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-border border border-border">
          {reviews.map((review, index) => (
            <li key={review.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start">
              <MoveButtons
                index={index}
                count={reviews.length}
                label={`review by ${review.authorName}`}
                disabled={busy}
                onMove={(from, to) => reorder.run({ orderedIds: moveItem(reviews, from, to).map((entry) => entry.id) })}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-sub text-sm font-bold uppercase tracking-widest text-white">
                    {review.authorName}
                  </span>
                  <Stars rating={review.rating} />
                  {review.dateLabel && <span className="font-body text-xs text-muted">{review.dateLabel}</span>}
                  {review.verified && <StatusBadge tone="neutral">Verified</StatusBadge>}
                  <StatusBadge tone={review.published ? "success" : "warning"}>
                    {review.published ? "Published" : "Hidden"}
                  </StatusBadge>
                </div>
                <p className="mt-1 font-body text-sm text-white/80">&ldquo;{review.body}&rdquo;</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => publish.run({ id: review.id, published: !review.published })}
                  disabled={busy}
                  className={buttonClass.ghost}
                >
                  {review.published ? "Hide" : "Publish"}
                </button>
                <button type="button" onClick={() => setDraft({ ...review })} className={buttonClass.ghost}>
                  <Pencil className="h-3.5 w-3.5" aria-hidden />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDelete(review)}
                  aria-label={`Delete review by ${review.authorName}`}
                  className={buttonClass.ghost}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal open={draft !== null} onClose={() => setDraft(null)} title={draft?.id ? "Edit review" : "Add review"}>
        {draft && (
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput
                label="Name"
                value={draft.authorName}
                onChange={(authorName) => setDraft({ ...draft, authorName })}
                maxLength={80}
                placeholder="e.g. Matthew S."
              />
              <TextInput
                label="Date label"
                value={draft.dateLabel}
                onChange={(dateLabel) => setDraft({ ...draft, dateLabel })}
                maxLength={40}
                placeholder="e.g. Dec 2024"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="review-rating" className={labelClass}>
                Rating
              </label>
              <select
                id="review-rating"
                value={draft.rating}
                onChange={(event) => setDraft({ ...draft, rating: Number(event.target.value) })}
                className={inputClass}
              >
                {[5, 4, 3, 2, 1].map((rating) => (
                  <option key={rating} value={rating}>
                    {rating} star{rating === 1 ? "" : "s"}
                  </option>
                ))}
              </select>
            </div>
            <TextInput
              label="Review"
              value={draft.body}
              onChange={(body) => setDraft({ ...draft, body })}
              maxLength={1000}
              rows={5}
            />
            <div className="flex flex-wrap gap-6">
              <Toggle label="Verified buyer" checked={draft.verified} onChange={(verified) => setDraft({ ...draft, verified })} />
              <Toggle label="Published" checked={draft.published} onChange={(published) => setDraft({ ...draft, published })} />
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setDraft(null)} className={buttonClass.secondary}>
                Cancel
              </button>
              <button type="button" onClick={() => save.run(draft)} disabled={save.pending} className={buttonClass.primary}>
                Save and publish
              </button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete review?"
        description={
          pendingDelete
            ? `The review by ${pendingDelete.authorName} will be removed. To hide it temporarily, use Hide instead.`
            : undefined
        }
        confirmLabel="Delete"
        tone="danger"
        pending={remove.pending}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => pendingDelete && remove.run({ id: pendingDelete.id })}
      />
    </div>
  );
}
