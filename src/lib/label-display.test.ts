import { test } from "node:test";
import assert from "node:assert/strict";
import { displayLabels, publicPendingLabels, applyLabelDecision, FALLBACK_LABELS } from "./label-display";
import { FALLBACK_LABELS as GENERATOR_FALLBACKS } from "./moderation.server";

const ai = ["Every Bit Counts", "Keep It Growing", "Rooted Together", "Lift Us Up", "Big Love", "Game Changer", "Legend Status"];
const entry = (status: string, position = 2, text = "My Custom Words") => ({
  position, text, status, moderation_log_id: null, created_at: "2026-12-04T00:00:00Z",
});

const withNeutralAt2 = [ai[0], ai[1], FALLBACK_LABELS[2], ...ai.slice(3)];

test("a pending custom label shows the neutral label, not its text and not the AI label", () => {
  assert.deepEqual(displayLabels(ai, [entry("pending")]), withNeutralAt2);
});

test("an approved custom label replaces the AI label at its position only", () => {
  assert.deepEqual(displayLabels(ai, [entry("approved")]), [ai[0], ai[1], "My Custom Words", ...ai.slice(3)]);
});

test("a rejected custom label shows the neutral label", () => {
  assert.deepEqual(displayLabels(ai, [entry("rejected")]), withNeutralAt2);
});

test("no custom label at a position shows the AI label", () => {
  assert.deepEqual(displayLabels(ai, null), ai);
});

test("a missing AI label falls back to the neutral label for that position", () => {
  assert.deepEqual(displayLabels([], null), FALLBACK_LABELS);
  const gap = [...ai.slice(0, 3), "  ", ...ai.slice(4)];
  assert.equal(displayLabels(gap, null)[3], FALLBACK_LABELS[3]);
});

test("unknown statuses and malformed entries are never shown", () => {
  assert.deepEqual(displayLabels(ai, [entry("live"), { position: 9, text: "x", status: "approved" }, "x", null]), ai);
});

test("public pages get approved text and blank markers, never unapproved text or review ids", () => {
  const stored = [
    { ...entry("pending", 0, "P"), moderation_log_id: "log-1" },
    { ...entry("approved", 1, "A"), moderation_log_id: "log-2" },
    entry("rejected", 2, "R"),
  ];
  const out = publicPendingLabels(stored)!;
  assert.deepEqual(out.map((e) => e.text), ["", "A", ""]);
  assert.deepEqual(out.map((e) => e.status), ["pending", "approved", "pending"]);
  assert.ok(out.every((e) => e.moderation_log_id === null));
  assert.ok(!JSON.stringify(out).match(/"P"|"R"|log-/));
  // the donor view built from the public version matches the one built from the full list
  assert.deepEqual(displayLabels(ai, out), displayLabels(ai, stored));
  assert.equal(publicPendingLabels(null), null);
});

test("an admin decision changes only the entry tied to that review row", () => {
  const stored = [{ ...entry("pending", 2), moderation_log_id: "log-1" }, { ...entry("pending", 4, "Other"), moderation_log_id: "log-2" }];
  const ok = applyLabelDecision(stored, "log-1", 2, "approved");
  assert.equal(ok.matched, true);
  assert.deepEqual(ok.labels.map((e) => (e as { status: string }).status), ["approved", "pending"]);
  assert.equal(applyLabelDecision(stored, "log-1", 2, "rejected").labels.map((e) => (e as { status: string }).status)[0], "rejected");
  assert.equal(applyLabelDecision(stored, "log-9", 2, "approved").matched, false);
  assert.equal(applyLabelDecision(null, "log-1", 2, "approved").matched, false);
});

test("display and generation share one neutral list", () => {
  assert.equal(FALLBACK_LABELS, GENERATOR_FALLBACKS);
});
