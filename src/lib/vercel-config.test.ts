import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

type Rule = { source: string; headers: { key: string; value: string }[] };
const config = JSON.parse(readFileSync("vercel.json", "utf8")) as Record<string, unknown> & {
  headers: Rule[];
};
const rules = config.headers;

function headersFor(path: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const rule of rules) {
    if (!new RegExp(`^${rule.source}$`).test(path)) continue;
    for (const h of rule.headers) out.set(h.key, h.value);
  }
  return out;
}

const SIX = [
  "Content-Security-Policy",
  "Strict-Transport-Security",
  "X-Frame-Options",
  "X-Content-Type-Options",
  "Referrer-Policy",
  "Permissions-Policy",
];

test("every ordinary page and API path gets all six security headers", () => {
  for (const path of ["/", "/browse", "/campaigns/abc", "/api/public/webhooks/stripe", "/embedded"]) {
    const got = headersFor(path);
    for (const key of SIX) assert.ok(got.has(key), `${path} is missing ${key}`);
    assert.equal(got.get("X-Frame-Options"), "SAMEORIGIN");
    assert.match(got.get("Content-Security-Policy") ?? "", /frame-ancestors 'self'/);
  }
});

test("the embeddable widget can still be framed by other sites", () => {
  const got = headersFor("/embed/abc");
  assert.equal(got.has("X-Frame-Options"), false);
  assert.match(got.get("Content-Security-Policy") ?? "", /frame-ancestors \*/);
  for (const key of SIX.filter((k) => k !== "X-Frame-Options")) {
    assert.ok(got.has(key), `embed is missing ${key}`);
  }
});

test("no rewrite, route or redirect sends server paths to a static page", () => {
  for (const key of ["rewrites", "routes", "redirects"]) {
    assert.equal(key in config, false);
  }
});
