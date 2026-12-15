import { test } from "node:test";
import assert from "node:assert/strict";
import { render } from "@react-email/render";
import { createElement } from "react";
import { contactEmailRequest, contactSubmissionSchema } from "./contact-email";
import { deliverContactMessage } from "./contact-email.server";
import { template } from "./email-templates/contact-message";

const entry = { name: "Sam", email: "sam@example.com", subject: "General questions" as const, message: "A question\nWith details", hp: "", submissionId: "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa" };
for (const [subject, recipient] of [
  ["General questions", "hello@thecosign.app"],
  ["Trust & Safety", "safety@thecosign.app"],
  ["Creator Support", "creators@thecosign.app"],
  ["Media", "press@thecosign.app"],
] as const) {
  test(`${subject} sends the form data to ${recipient}`, async () => {
    const data = { ...entry, subject };
    let sends = 0;
    const result = await deliverContactMessage(data, async (name, to, options) => {
      sends++;
      assert.equal(name, "contact-message");
      assert.equal(to, recipient);
      assert.deepEqual(options, { templateData: { name: data.name, email: data.email, subject, message: data.message }, replyTo: data.email, idempotencyKey: `contact-message-${entry.submissionId}` });
      return { sent: true };
    });
    assert.equal(sends, 1);
    assert.equal(result.sent, true);
  });
}
test("rejects invalid email, subject and empty message", () => {
  for (const changed of [{ email: "invalid" }, { subject: "Other" }, { message: "  " }, { name: " " }]) {
    assert.equal(contactSubmissionSchema.safeParse({ ...entry, ...changed }).success, false);
  }
});
test("ignores browser-supplied recipient and template", () => {
  const data = contactSubmissionSchema.parse({ ...entry, to: "attacker@example.com", template: "donation-receipt" });
  assert.equal(contactEmailRequest(data)[1], "hello@thecosign.app");
  assert.equal(contactEmailRequest(data)[0], "contact-message");
});
test("honeypot prevents sending", async () => {
  const result = await deliverContactMessage({ ...entry, hp: "spam" }, async () => { throw new Error("Should not send"); });
  assert.equal(result.sent, false);
});
test("suppression and failed sends never report success", async () => {
  assert.equal((await deliverContactMessage(entry, async () => ({ sent: false, reason: "recipient_suppressed" }))).sent, false);
  assert.equal((await deliverContactMessage(entry, async () => { throw new Error("Test send failure"); })).sent, false);
});
test("email includes every entry and escapes submitted HTML", async () => {
  const html = await render(createElement(template.component, { ...entry, message: '<script>unsafe</script>\nDetails' }));
  assert.ok(html.includes("Sam"));
  assert.ok(html.includes("sam@example.com"));
  assert.ok(html.includes("General questions"));
  assert.ok(html.includes("&lt;script&gt;unsafe&lt;/script&gt;"));
  assert.ok(html.includes("Details"));
});
