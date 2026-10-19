import { test, expect } from "bun:test";
import { checkoutReturnOrigin } from "./checkout-origin";

test("preview payments return to the browser's preview address, not localhost", () => {
  expect(checkoutReturnOrigin("https://id-preview--da92da4b-23fb-4b13-b8fe-ba9f956acb11.lovable.app"))
    .toBe("https://id-preview--da92da4b-23fb-4b13-b8fe-ba9f956acb11.lovable.app");
});
test("rejects third-party payment return addresses", () => {
  expect(() => checkoutReturnOrigin("https://attacker.example")).toThrow();
});