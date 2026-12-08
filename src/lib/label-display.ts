/**
 * Donation button labels: the one place that decides what a donor sees.
 * Browser-safe. moderation.server.ts re-exports the constants below, so label
 * generation and label display always share the same neutral list.
 */

/** The seven preset donation amounts, smallest to largest. */
export const PRESET_AMOUNTS = [10, 25, 50, 100, 250, 500, 1000] as const;

/** Neutral fallbacks used when a generated label fails moderation, or the AI call fails. */
export const FALLBACK_LABELS = [
  "With Love",
  "Community First",
  "In Solidarity",
  "Together We Rise",
  "For the Culture",
  "Unstoppable",
  "All In",
];

export type PendingLabelStatus = "pending" | "approved" | "rejected";

/** One creator-written label, stored in campaigns.pending_labels. */
export interface PendingLabel {
  position: number;
  text: string;
  status: PendingLabelStatus;
  moderation_log_id: string | null;
  created_at: string;
}

const STATUSES: readonly string[] = ["pending", "approved", "rejected"];

/** Keep only well-formed entries; anything else is ignored rather than shown. */
export function parsePendingLabels(raw: unknown): PendingLabel[] {
  if (!Array.isArray(raw)) return [];
  const out: PendingLabel[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const e = item as Record<string, unknown>;
    const position = e["position"];
    const text = typeof e["text"] === "string" ? e["text"].trim() : "";
    const status = e["status"];
    if (typeof position !== "number" || !Number.isInteger(position)) continue;
    if (position < 0 || position >= PRESET_AMOUNTS.length) continue;
    if (typeof status !== "string" || !STATUSES.includes(status)) continue;
    // Only approved entries need text: public pages receive unapproved ones blank.
    if (!text && status === "approved") continue;
    out.push({
      position,
      text,
      status: status as PendingLabelStatus,
      moderation_log_id: typeof e["moderation_log_id"] === "string" ? e["moderation_log_id"] : null,
      created_at: typeof e["created_at"] === "string" ? e["created_at"] : "",
    });
  }
  return out;
}

/**
 * What a public page may receive: approved entries, plus a blank marker for
 * each position whose custom label is not approved, so the donor view knows
 * to show the neutral label there. Pending and rejected text, the difference
 * between them, and review ids are removed on the server.
 */
export function publicPendingLabels(raw: unknown): PendingLabel[] | null {
  const out = parsePendingLabels(raw).map((e): PendingLabel =>
    e.status === "approved"
      ? { ...e, moderation_log_id: null }
      : { position: e.position, text: "", status: "pending", moderation_log_id: null, created_at: "" },
  );
  return out.length ? out : null;
}

/** Admin decision on one custom label: set the status of the entry tied to that review row. */
export function applyLabelDecision(
  raw: unknown,
  logId: string,
  position: number,
  decision: "approved" | "rejected",
): { labels: unknown[]; matched: boolean } {
  const list: unknown[] = Array.isArray(raw) ? raw : [];
  let matched = false;
  const labels = list.map((item) => {
    const e = item as Record<string, unknown> | null;
    if (e && typeof e === "object" && e["position"] === position && e["moderation_log_id"] === logId) {
      matched = true;
      return { ...e, status: decision };
    }
    return item;
  });
  return { labels, matched };
}

/** Replace a campaign's pending_labels with the public (approved-only) version. */
export function withPublicLabels<T extends object>(campaign: T): T & { pending_labels: PendingLabel[] | null } {
  const raw = (campaign as { pending_labels?: unknown }).pending_labels;
  return { ...campaign, pending_labels: publicPendingLabels(raw) };
}

/**
 * The label a donor sees under each preset amount, by position:
 *   1. the approved custom label, else
 *   2. if the creator wrote a custom label there that is pending or rejected,
 *      the neutral label (not the AI label), else
 *   3. the AI label in donation_labels, else
 *   4. the neutral label for that position, else
 *   5. null, meaning the plain dollar amount.
 * Pending and rejected custom text is never returned.
 */
export function displayLabels(donationLabels: unknown, pendingLabels: unknown): (string | null)[] {
  const approved = new Map<number, string>();
  const unapproved = new Set<number>();
  for (const e of parsePendingLabels(pendingLabels)) {
    if (e.status === "approved") approved.set(e.position, e.text);
    else unapproved.add(e.position);
  }
  const ai = Array.isArray(donationLabels) ? donationLabels : [];
  return PRESET_AMOUNTS.map((_, i) => {
    const custom = approved.get(i);
    if (custom) return custom;
    const neutral = FALLBACK_LABELS[i] ?? null;
    if (unapproved.has(i)) return neutral;
    const aiLabel: unknown = ai[i];
    if (typeof aiLabel === "string" && aiLabel.trim()) return aiLabel.trim();
    return neutral;
  });
}
