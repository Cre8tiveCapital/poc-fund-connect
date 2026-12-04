import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { generateLabels, normalizeLabels, FALLBACK_LABELS } from "./moderation.server";

const seven = ["Every Bit Counts", "Keep It Growing", "Rooted Together", "Lift Us Up", "Big Love", "Game Changer", "Legend Status"];
const realFetch = globalThis.fetch;
const toolReply = (labels: unknown) =>
  new Response(
    JSON.stringify({ choices: [{ message: { tool_calls: [{ function: { arguments: JSON.stringify({ labels }) } }] } }] }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
const withFetch = (impl: typeof fetch) => {
  globalThis.fetch = impl;
  process.env["LOVABLE_API_KEY"] = "test-key";
};
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env["LABEL_GEN_FORCE_FAIL"];
});

test("seven labels of up to four words are kept as they are", () => {
  assert.deepEqual(normalizeLabels(seven), { labels: seven, replaced: [] });
});
test("a label over four words is replaced by the neutral fallback, only in its position", () => {
  const input = [...seven];
  input[2] = "This label has five words";
  const out = normalizeLabels(input);
  assert.deepEqual(out.labels, [seven[0], seven[1], FALLBACK_LABELS[2], ...seven.slice(3)]);
  assert.deepEqual(out.replaced, [2]);
  assert.equal(out.failure, undefined);
});
test("six labels give no labels and are never padded", () => {
  assert.deepEqual(normalizeLabels(seven.slice(0, 6)), { labels: [], failure: "wrong_count", replaced: [] });
});
test("eight labels give no labels", () => {
  assert.equal(normalizeLabels([...seven, "Extra"]).failure, "wrong_count");
});
test("a blank or non-text item gives no labels", () => {
  assert.equal(normalizeLabels([...seven.slice(0, 6), "   "]).failure, "blank_label");
  assert.equal(normalizeLabels([...seven.slice(0, 6), null]).failure, "blank_label");
  assert.deepEqual(normalizeLabels([...seven.slice(0, 6), 7]).labels, []);
});
test("a value that is not a list gives no labels", () => {
  assert.equal(normalizeLabels("With Love").failure, "not_an_array");
  assert.equal(normalizeLabels(null).failure, "not_an_array");
});

test("LABEL_GEN_FORCE_FAIL=true returns no labels without calling the AI", async () => {
  let called = 0;
  withFetch((async () => (called++, toolReply(seven))) as typeof fetch);
  process.env["LABEL_GEN_FORCE_FAIL"] = "true";
  assert.deepEqual(await generateLabels({ title: "Garden" }), []);
  assert.equal(called, 0);
});
test("any other LABEL_GEN_FORCE_FAIL value leaves generation unchanged", async () => {
  withFetch((async () => toolReply(seven)) as typeof fetch);
  for (const value of ["false", "TRUE", "1", ""]) {
    process.env["LABEL_GEN_FORCE_FAIL"] = value;
    assert.deepEqual(await generateLabels({ title: "Garden" }), seven);
  }
});
test("network error, 401, 429, 500 and non-JSON replies all return no labels", async () => {
  const cases: (typeof fetch)[] = [
    (async () => { throw new TypeError("fetch failed"); }) as typeof fetch,
    (async () => new Response("nope", { status: 401 })) as typeof fetch,
    (async () => new Response("slow down", { status: 429 })) as typeof fetch,
    (async () => new Response("boom", { status: 500 })) as typeof fetch,
    (async () => new Response("<html>not json</html>", { status: 200 })) as typeof fetch,
    (async () => new Response(JSON.stringify({ choices: [{ message: { content: "Here are labels!" } }] }), { status: 200 })) as typeof fetch,
    (async () => toolReply(seven.slice(0, 6))) as typeof fetch,
  ];
  for (const impl of cases) {
    withFetch(impl);
    assert.deepEqual(await generateLabels({ title: "Garden" }), []);
  }
});
test("the request carries a timeout and an aborted request returns no labels", async () => {
  let signal: AbortSignal | undefined;
  withFetch((async (_url: unknown, init?: RequestInit) => {
    signal = init?.signal ?? undefined;
    throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
  }) as typeof fetch);
  assert.deepEqual(await generateLabels({ title: "Garden" }), []);
  assert.ok(signal instanceof AbortSignal);
});
