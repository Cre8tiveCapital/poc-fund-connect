import { test } from "node:test";
import assert from "node:assert/strict";
import { contactEmailLink } from "./contact-email";

test("General questions go to hello@thecosign.app", () => {
  const link = new URL(contactEmailLink("General questions", "Sam", "sam@example.com", "A question"));
  assert.equal(link.pathname, "hello@thecosign.app");
  assert.equal(link.searchParams.get("subject"), "General questions — Contact from Sam");
  assert.equal(link.searchParams.get("body"), "From: Sam <sam@example.com>\n\nA question");
});

test("Trust & Safety goes to safety@thecosign.app", () => {
  const link = new URL(contactEmailLink("Trust & Safety", "Sam", "sam@example.com", "A concern"));
  assert.equal(link.pathname, "safety@thecosign.app");
  assert.equal(link.searchParams.get("subject"), "Trust & Safety — Contact from Sam");
  assert.equal(link.searchParams.get("body"), "From: Sam <sam@example.com>\n\nA concern");
});