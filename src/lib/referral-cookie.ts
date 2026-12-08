// Signed referral cookie: "<code>.<capturedAtMs>.<hmac-sha256 hex>".
// The signature covers the code and the capture time, so neither can be edited
// in the browser to extend the 30-day attribution window.

export const REFERRAL_COOKIE_NAME = "cosign_ref";
export const REFERRAL_WINDOW_DAYS = 30;
export const REFERRAL_WINDOW_MS = REFERRAL_WINDOW_DAYS * 24 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

export type ReferralCookie = { code: string; capturedAt: number };

export async function hmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function signReferralCookie(code: string, secret: string, nowMs: number): Promise<string> {
  const payload = `${code}.${nowMs}`;
  return `${payload}.${await hmacHex(secret, payload)}`;
}

/** Returns the code only when the signature is valid and the capture is at most 30 days old. */
export async function verifyReferralCookie(
  value: string | undefined | null, secret: string, nowMs: number,
): Promise<ReferralCookie | null> {
  if (!value || !secret) return null;
  const m = /^([a-z0-9]{3,32})\.(\d{10,16})\.([a-f0-9]{64})$/i.exec(value);
  if (!m) return null;
  const code = m[1]!;
  const capturedAt = Number(m[2]);
  const expected = await hmacHex(secret, `${code}.${m[2]}`);
  if (!constantTimeEqual(expected, m[3]!.toLowerCase())) return null;
  if (!Number.isFinite(capturedAt) || capturedAt > nowMs + CLOCK_SKEW_MS) return null;
  if (nowMs - capturedAt > REFERRAL_WINDOW_MS) return null;
  return { code, capturedAt };
}

export function referralCookieFromHeader(cookieHeader: string | undefined | null): string | undefined {
  const m = /(?:^|;\s*)cosign_ref=([^;]+)/.exec(cookieHeader ?? "");
  return m ? m[1] : undefined;
}

/** True when the referrer and the donor are the same person, by account or by email. */
export function isSamePerson(
  referrer: { userId: string; email?: string | null },
  donor: { userIds: Array<string | null | undefined>; emails: Array<string | null | undefined> },
): boolean {
  if (donor.userIds.some((id) => !!id && id === referrer.userId)) return true;
  const refEmail = referrer.email?.trim().toLowerCase();
  if (!refEmail) return false;
  return donor.emails.some((e) => !!e && e.trim().toLowerCase() === refEmail);
}
