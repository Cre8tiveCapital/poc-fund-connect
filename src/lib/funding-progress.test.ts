import { test } from "node:test";
import assert from "node:assert/strict";
import { fundingProgress } from "./funding-progress";

test("$60 toward $300,000 is 0.02%, not zero", () => {
  assert.deepEqual(fundingProgress(60, 300000), { value: 0.02, label: "0.02" });
});
test("positive funding below display precision never reads zero", () => {
  assert.equal(fundingProgress(1, 300000).label, "<0.01");
});
test("empty and completed campaigns stay within the progress range", () => {
  assert.equal(fundingProgress(0, 300000).value, 0);
  assert.equal(fundingProgress(400000, 300000).value, 100);
  assert.equal(fundingProgress(0, 0).value, 0);
});