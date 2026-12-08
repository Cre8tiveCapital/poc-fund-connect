// Proof that an AI label set is the one this server generated for a creator's
// preview. Token: "<expiresAtMs>.<hmac-sha256 hex>". The signature covers the
// creator, the title the labels were written for, the labels and the expiry,
// so a set cannot be edited, reused by someone else, or replayed after an hour.
import { hmacHex, constantTimeEqual } from "./referral-cookie";

export const LABEL_SIGNATURE_TTL_MS = 60 * 60 * 1000;

const secret = () => process.env["REFERRAL_COOKIE_SECRET"] ?? "";

const message = (userId: string, title: string, labels: string[], exp: number) =>
  `donation-labels:v1|${userId}|${exp}|${JSON.stringify([title.trim(), labels])}`;

/** Returns null when no signing secret is configured, so unsigned sets are refused. */
export async function signLabels(
  input: { userId: string; title: string; labels: string[] },
  nowMs: number = Date.now(),
): Promise<string | null> {
  const key = secret();
  if (!key) return null;
  const exp = nowMs + LABEL_SIGNATURE_TTL_MS;
  return `${exp}.${await hmacHex(key, message(input.userId, input.title, input.labels, exp))}`;
}

export async function verifyLabels(
  input: { userId: string; title: string; labels: string[]; signature: string | undefined | null },
  nowMs: number = Date.now(),
): Promise<boolean> {
  const key = secret();
  if (!key || !input.signature) return false;
  const dot = input.signature.indexOf(".");
  if (dot < 1) return false;
  const exp = Number(input.signature.slice(0, dot));
  if (!Number.isSafeInteger(exp) || exp <= nowMs || exp - nowMs > LABEL_SIGNATURE_TTL_MS) return false;
  const expected = await hmacHex(key, message(input.userId, input.title, input.labels, exp));
  return constantTimeEqual(input.signature.slice(dot + 1), expected);
}
