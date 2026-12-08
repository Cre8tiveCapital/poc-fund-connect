import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { checkCustomLabels, LABEL_REJECTED_MESSAGE, LABEL_UNCHECKED_MESSAGE } from "./custom-labels.server";
import { signLabels, verifyLabels, LABEL_SIGNATURE_TTL_MS } from "./label-signature.server";

const verdict = (decision: string, categories: string[] = []) => ({ decision, confidence: 0.9, reason: "r", categories });
const moderate = async (text: string) =>
  text === "ok" ? verdict("approved")
  : text === "hmm" ? verdict("flagged")
  : text === "bad" ? verdict("rejected")
  : text === "down" ? verdict("flagged", ["check_failed"])
  : verdict("something_new");
const run = (texts: string[]) =>
  checkCustomLabels(texts.map((text, position) => ({ position, text })), moderate, "2026-12-04T00:00:00Z");

test("an approved label is stored as approved with nothing to review", async () => {
  const out = await run(["ok"]);
  assert.deepEqual(out.entries.map((e) => e.status), ["approved"]);
  assert.equal(out.reviews.length + out.errors.length + out.notices.length, 0);
});

test("a review label is stored as pending and queued for an admin", async () => {
  const out = await run(["hmm"]);
  assert.deepEqual(out.entries.map((e) => e.status), ["pending"]);
  assert.deepEqual(out.reviews.map((r) => r.position), [0]);
  assert.equal(out.errors.length, 0);
});

test("a rejected label blocks the save with a message for its field", async () => {
  const out = await run(["ok", "bad"]);
  assert.deepEqual(out.errors, [{ position: 1, message: LABEL_REJECTED_MESSAGE }]);
});

test("a label that could not be checked is dropped without blocking the save", async () => {
  const out = await run(["ok", "down"]);
  assert.deepEqual(out.entries.map((e) => [e.position, e.status]), [[0, "approved"]]);
  assert.deepEqual(out.notices, [{ position: 1, message: LABEL_UNCHECKED_MESSAGE }]);
  assert.equal(out.errors.length, 0);
});

test("an unrecognised result waits for review instead of going live", async () => {
  assert.deepEqual((await run(["???"])).entries.map((e) => e.status), ["pending"]);
});

const labels = ["a", "b", "c", "d", "e", "f", "g"];
const base = { userId: "user-1", title: "Help the bakery", labels };
afterEach(() => { delete process.env["REFERRAL_COOKIE_SECRET"]; });

test("a signed AI label set verifies for the same creator, title and labels", async () => {
  process.env["REFERRAL_COOKIE_SECRET"] = "test-secret";
  const signature = await signLabels(base, 1_000);
  assert.equal(await verifyLabels({ ...base, signature }, 2_000), true);
});

test("an altered, borrowed, expired or unsigned label set is refused", async () => {
  process.env["REFERRAL_COOKIE_SECRET"] = "test-secret";
  const signature = await signLabels(base, 1_000);
  assert.equal(await verifyLabels({ ...base, labels: ["My own text", ...labels.slice(1)], signature }, 2_000), false);
  assert.equal(await verifyLabels({ ...base, userId: "user-2", signature }, 2_000), false);
  assert.equal(await verifyLabels({ ...base, title: "Another campaign", signature }, 2_000), false);
  assert.equal(await verifyLabels({ ...base, signature }, 1_000 + LABEL_SIGNATURE_TTL_MS), false);
  assert.equal(await verifyLabels({ ...base, signature: `${9e15}.${signature!.split(".")[1]}` }, 2_000), false);
  assert.equal(await verifyLabels({ ...base, signature: null }, 2_000), false);
});

test("without a signing secret nothing is signed or accepted", async () => {
  assert.equal(await signLabels(base, 1_000), null);
  assert.equal(await verifyLabels({ ...base, signature: "123.abc" }, 2_000), false);
});
