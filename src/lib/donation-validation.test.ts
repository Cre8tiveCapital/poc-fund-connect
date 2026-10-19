import { test } from "node:test";
import assert from "node:assert/strict";
import { checkoutInput, platformInput } from "./donation-validation";

const input = {
  return_origin: "https://thecosign.app",
  campaign_id: "f1e58ead-ed58-4d32-b50f-eba0022dcf0a",
  donor_name: "Limit test",
  donor_email: "limit@example.com",
  tip_amount: 0,
};

for (const [name, schema] of [["campaign/team", checkoutInput], ["platform", platformInput]] as const) {
  test(`${name} donations accept $1 and reject amounts below $1`, () => {
    assert.equal(schema.parse({ ...input, amount: 1 }).amount, 1);
    for (const amount of [0, 0.99, -1]) {
      assert.equal(schema.safeParse({ ...input, amount }).success, false);
    }
  });
  test(`${name} donations accept $50,000 and reject amounts above $50,000`, () => {
    assert.equal(schema.parse({ ...input, amount: 50000 }).amount, 50000);
    for (const amount of [50000.01, 100000, Infinity, NaN]) {
      assert.equal(schema.safeParse({ ...input, amount }).success, false);
    }
  });
}