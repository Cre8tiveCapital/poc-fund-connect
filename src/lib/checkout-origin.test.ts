import { test } from "node:test";
import assert from "node:assert/strict";
import { checkoutReturnOrigin } from "./checkout-origin";

test("preview payments return to the browser's preview address, not localhost", () => {
  assert.equal(checkoutReturnOrigin("https://id-preview--da92da4b-23fb-4b13-b8fe-ba9f956acb11.lovable.app"),
    "https://id-preview--da92da4b-23fb-4b13-b8fe-ba9f956acb11.lovable.app");
});
test("rejects third-party payment return addresses", () => {
  assert.throws(() => checkoutReturnOrigin("https://attacker.example"));
});