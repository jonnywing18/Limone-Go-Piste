"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useSession } from "@/hooks/SessionProvider";
import { FEEDBACK_LIMITS } from "@/lib/config/limits";

const CATEGORIES = ["Map & routing", "Location accuracy", "Group & invites", "Stats & tracking", "Something else"];

function FeedbackPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { submitFeedback } = useSession();
  const [rating, setRating] = useState(0);
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [comment, setComment] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const screen = params.get("screen") ?? "unknown";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (rating === 0) return;
    setSubmitting(true);
    try {
      await submitFeedback({ rating, category, comment, contactEmail: null, screen });
      setSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-xl font-bold">Thanks for the feedback!</h1>
        <p className="text-sm text-snow-muted">It genuinely helps shape the next pilot build.</p>
        <Button onClick={() => router.push("/map")}>Back to map</Button>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-5 px-4 pb-10 pt-[calc(env(safe-area-inset-top)+1rem)]">
      <h1 className="text-xl font-bold">Feedback</h1>

      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <div>
          <p className="mb-2 text-sm font-semibold">How was your experience?</p>
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRating(n)}
                aria-label={`${n} star${n === 1 ? "" : "s"}`}
                aria-pressed={rating === n}
                className={`touch-target flex-1 rounded-lg border text-lg font-bold ${
                  rating >= n ? "border-accent bg-accent/15 text-accent" : "border-border-strong bg-surface-raised text-snow-muted"
                }`}
              >
                ★
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-2 block text-sm font-semibold" htmlFor="category">
            Category
          </label>
          <select
            id="category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-12 w-full rounded-lg border border-border-strong bg-surface-raised px-3 text-snow"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-2 block text-sm font-semibold" htmlFor="comment">
            Comments (optional)
          </label>
          <textarea
            id="comment"
            value={comment}
            onChange={(e) => setComment(e.target.value.slice(0, FEEDBACK_LIMITS.maxCommentLength))}
            rows={4}
            maxLength={FEEDBACK_LIMITS.maxCommentLength}
            className="w-full rounded-lg border border-border-strong bg-surface-raised p-3 text-snow"
          />
          <p className="mt-1 text-right text-xs text-snow-faint">
            {comment.length}/{FEEDBACK_LIMITS.maxCommentLength}
          </p>
        </div>

        <p className="text-xs text-snow-faint">Your exact location is never included with feedback.</p>

        <Button type="submit" size="lg" className="w-full justify-center" disabled={rating === 0 || submitting}>
          {submitting ? "Sending…" : "Send feedback"}
        </Button>
      </form>
    </main>
  );
}

export default function FeedbackPage() {
  return (
    <Suspense>
      <FeedbackPageInner />
    </Suspense>
  );
}
