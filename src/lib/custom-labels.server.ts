// Decides what happens to each creator-written donation label at save time.
import type { PendingLabel } from "./label-display";

export const LABEL_REJECTED_MESSAGE =
  "This label can't be used because it breaks our community rules. Try different wording.";
export const LABEL_UNCHECKED_MESSAGE = "We couldn't check this label right now. Try again.";

type Verdict = { decision: string; confidence: number; reason: string; categories: string[] };
export type LabelIssue = { position: number; message: string };
export type LabelReview = { position: number; text: string; verdict: Verdict };

/**
 * APPROVE: stored as approved, live at once. REVIEW: stored as pending for an
 * admin. REJECT: reported in `errors`, which blocks the save. Check
 * unavailable: that label is dropped and reported in `notices`; the save goes on.
 * Anything unrecognised waits for an admin rather than going live.
 */
export async function checkCustomLabels(
  labels: { position: number; text: string }[],
  moderate: (text: string) => Promise<Verdict>,
  nowIso: string,
): Promise<{ entries: PendingLabel[]; reviews: LabelReview[]; rejected: LabelReview[]; errors: LabelIssue[]; notices: LabelIssue[] }> {
  const seen = new Set<number>();
  const unique = labels.filter((l) => !seen.has(l.position) && seen.add(l.position));
  const verdicts = await Promise.all(unique.map((l) => moderate(l.text)));

  const entries: PendingLabel[] = [];
  const reviews: LabelReview[] = [];
  const rejected: LabelReview[] = [];
  const errors: LabelIssue[] = [];
  const notices: LabelIssue[] = [];
  unique.forEach((l, i) => {
    const verdict = verdicts[i]!;
    if (verdict.categories.includes("check_failed")) {
      notices.push({ position: l.position, message: LABEL_UNCHECKED_MESSAGE });
    } else if (verdict.decision === "rejected") {
      errors.push({ position: l.position, message: LABEL_REJECTED_MESSAGE });
      rejected.push({ ...l, verdict });
    } else if (verdict.decision === "approved") {
      entries.push({ position: l.position, text: l.text, status: "approved", moderation_log_id: null, created_at: nowIso });
    } else {
      entries.push({ position: l.position, text: l.text, status: "pending", moderation_log_id: null, created_at: nowIso });
      reviews.push({ ...l, verdict });
    }
  });
  return { entries, reviews, rejected, errors, notices };
}
