import { test } from "node:test";
import assert from "node:assert/strict";
import { calculatePaymentAmounts, checkoutInput, platformInput } from "./donation-validation";

const input = {
  return_origin: "https://thecosign.app",
  campaign_id: "f1e58ead-ed58-4d32-b50f-eba0022dcf0a",
  donor_name: "Limit test",
  donor_email: "limit@example.com",
  tip_percent: 0,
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

test("server computes $50 plus 5% as $2.50 tip and $52.50 total", () => {
  const parsed = checkoutInput.parse({ ...input, amount: 50, tip_percent: 5 });
  assert.deepEqual(calculatePaymentAmounts(parsed.amount, parsed.tip_percent), {
    donationCents: 5000, tipCents: 250, totalCents: 5250, amount: 50, tipAmount: 2.5,
  });
});

test("tampered calculated fields cannot override donation, percentage tip or total", () => {
  const parsed = checkoutInput.parse({
    ...input, amount: 50, tip_percent: 5, tip_amount: 0, total: 1,
    donation_amount_cents: 1, tip_amount_cents: 0, total_amount_cents: 1,
  });
  assert.equal("tip_amount" in parsed, false);
  assert.equal("total" in parsed, false);
  assert.equal("donation_amount_cents" in parsed, false);
  assert.equal("tip_amount_cents" in parsed, false);
  assert.equal("total_amount_cents" in parsed, false);
  assert.equal(calculatePaymentAmounts(parsed.amount, parsed.tip_percent).totalCents, 5250);
});

test("checkout requires the tip choice rather than accepting an old calculated amount", () => {
  const { tip_percent, ...legacy } = input;
  assert.equal(checkoutInput.safeParse({ ...legacy, amount: 50, tip_amount: 2.5 }).success, false);
});

test("opting out calculates zero tip and a $50 total", () => {
  assert.equal(calculatePaymentAmounts(50, 0).totalCents, 5000);
  assert.equal(calculatePaymentAmounts(50, 0).tipCents, 0);
});

test("tips round to whole cents before totals are added", () => {
  assert.deepEqual(calculatePaymentAmounts(10.10, 5), {
    donationCents: 1010, tipCents: 51, totalCents: 1061, amount: 10.10, tipAmount: 0.51,
  });
});

test("platform checkout ignores a submitted total and converts the chosen $10.10 to 1010 cents", () => {
  const parsed = platformInput.parse({ ...input, amount: 10.10, total_amount_cents: 1 });
  assert.equal("total_amount_cents" in parsed, false);
  assert.equal(calculatePaymentAmounts(parsed.amount, 0).totalCents, 1010);
});