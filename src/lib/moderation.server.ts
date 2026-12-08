// Server-only AI helpers for content moderation and donation-label generation.
// Uses the Lovable AI Gateway. Never import this from client code.

const GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";
const MODEL = "google/gemini-3.6-flash";

type ChatMessage = { role: "system" | "user"; content: unknown };

/** A gateway failure with a short machine-readable type for server logs. */
class GatewayError extends Error {
  constructor(
    message: string,
    readonly failure: string,
  ) {
    super(message);
    this.name = "GatewayError";
  }
}

const isTimeout = (err: unknown) => {
  const name = (err as { name?: string } | null)?.name;
  return name === "TimeoutError" || name === "AbortError";
};

async function callGateway(
  messages: ChatMessage[],
  schemaTool?: Record<string, unknown>,
  maxTokens?: number,
  timeoutMs?: number,
) {
  const apiKey = process.env.LOVABLE_API_KEY;
  if (!apiKey) throw new GatewayError("Missing LOVABLE_API_KEY", "missing_api_key");

  const body: Record<string, unknown> = { model: MODEL, messages };
  if (maxTokens) body.max_tokens = maxTokens;
  if (schemaTool) {
    body.tools = [{ type: "function", function: schemaTool }];
    body.tool_choice = { type: "function", function: { name: schemaTool.name } };
  }

  let res: Response;
  try {
    res = await fetch(GATEWAY, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
    });
  } catch (err: any) {
    throw isTimeout(err)
      ? new GatewayError(`AI request timed out after ${timeoutMs}ms`, "timeout")
      : new GatewayError(err?.message ?? "AI request could not be sent", "network_error");
  }

  if (res.status === 429)
    throw new GatewayError("AI rate limit reached. Please try again shortly.", "http_429");
  if (res.status === 402)
    throw new GatewayError("AI credits exhausted. Add credits in Settings → Plans & credits.", "http_402");
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new GatewayError(`AI request failed [${res.status}]: ${text.slice(0, 400)}`, `http_${res.status}`);
  }

  let json: any;
  try {
    json = await res.json();
  } catch (err: any) {
    throw isTimeout(err)
      ? new GatewayError(`AI request timed out after ${timeoutMs}ms`, "timeout")
      : new GatewayError(err?.message ?? "AI response was not valid JSON", "invalid_json");
  }
  const choice = json?.choices?.[0]?.message;
  const toolArgs = choice?.tool_calls?.[0]?.function?.arguments;
  if (toolArgs) {
    try {
      return JSON.parse(toolArgs);
    } catch {
      return null;
    }
  }
  return choice?.content ?? null;
}

export type ModerationResult = {
  decision: "approved" | "flagged" | "rejected";
  confidence: number;
  reason: string;
  categories: string[];
};

const MODERATION_SYSTEM = `You are the content moderator for Cosign, a fundraising platform for Black and POC-owned community campaigns.
Review the submitted content and decide:
- "approved": safe to publish.
- "flagged": possibly problematic, needs a human to look (borderline solicitation, unverifiable medical/financial claims, aggressive tone, possible spam).
- "rejected": clearly violating — hate speech, slurs, harassment, threats, sexual content, illegal activity, doxxing, obvious scam/fraud, malware links.
Cultural context matters: reclaimed language, AAVE, community slang, and frank talk about racism are NOT violations.
Criticism of the platform is NOT a violation. Be permissive with tone, strict with harm.
confidence is 0-1 for how sure you are.`;

const MODERATION_TOOL = {
  name: "record_moderation",
  description: "Record the moderation decision for the submitted content.",
  parameters: {
    type: "object",
    properties: {
      decision: { type: "string", enum: ["approved", "flagged", "rejected"] },
      confidence: { type: "number" },
      reason: { type: "string" },
      categories: { type: "array", items: { type: "string" } },
    },
    required: ["decision", "confidence", "reason", "categories"],
    additionalProperties: false,
  },
};

export async function moderateText(text: string, kind: string): Promise<ModerationResult> {
  try {
    const out = await callGateway(
      [
        { role: "system", content: MODERATION_SYSTEM },
        { role: "user", content: `Content type: ${kind}\n\n---\n${text.slice(0, 6000)}\n---` },
      ],
      MODERATION_TOOL,
      undefined,
      // Donation label checks give up after ten seconds; other checks are unchanged.
      kind === "donation_label" ? LABEL_TIMEOUT_MS : undefined,
    );
    if (!out || typeof out !== "object") throw new Error("no structured result");
    return {
      decision: (out.decision as ModerationResult["decision"]) ?? "flagged",
      confidence: Number(out.confidence) || 0,
      reason: String(out.reason ?? ""),
      categories: Array.isArray(out.categories) ? out.categories.map(String) : [],
    };
  } catch (err: any) {
    console.warn("[moderation] falling back to flagged:", err?.message);
    // Fail safe: never auto-publish something we could not check for rejection.
    return {
      decision: "flagged",
      confidence: 0,
      reason: `Automatic check unavailable: ${err?.message ?? "unknown error"}`,
      categories: ["check_failed"],
    };
  }
}

export async function moderateImage(imageUrl: string): Promise<ModerationResult> {
  try {
    const out = await callGateway(
      [
        { role: "system", content: MODERATION_SYSTEM },
        {
          role: "user",
          content: [
            { type: "text", text: "Moderate this campaign image." },
            { type: "image_url", image_url: { url: imageUrl } },
          ],
        },
      ],
      MODERATION_TOOL,
    );
    if (!out || typeof out !== "object") throw new Error("no structured result");
    return {
      decision: (out.decision as ModerationResult["decision"]) ?? "flagged",
      confidence: Number(out.confidence) || 0,
      reason: String(out.reason ?? ""),
      categories: Array.isArray(out.categories) ? out.categories.map(String) : [],
    };
  } catch (err: any) {
    console.warn("[moderation] image check failed:", err?.message);
    return { decision: "flagged", confidence: 0, reason: "Image check unavailable", categories: ["check_failed"] };
  }
}

// Preset amounts and the neutral label list live in label-display.ts (browser-safe)
// so the donation form and label generation can never drift apart.
import { PRESET_AMOUNTS, FALLBACK_LABELS } from "./label-display";
export { PRESET_AMOUNTS, FALLBACK_LABELS };

const LABEL_TOOL = {
  name: "record_labels",
  description: "Record seven donation button labels for a campaign.",
  parameters: {
    type: "object",
    properties: {
      labels: { type: "array", items: { type: "string" } },
    },
    required: ["labels"],
    additionalProperties: false,
  },
};

/** Label generation gives up after this long and the campaign shows plain amounts. */
export const LABEL_TIMEOUT_MS = 10_000;
export const MAX_LABEL_WORDS = 4;

export type LabelFailure = "not_an_array" | "wrong_count" | "blank_label";

/**
 * Turn whatever the model returned into either seven usable labels or none.
 * A label over four words is swapped for the neutral fallback in its position;
 * anything other than exactly seven non-empty strings yields no labels at all,
 * so the donation form shows plain amounts. Partial sets are never padded.
 */
export function normalizeLabels(raw: unknown): {
  labels: string[];
  failure?: LabelFailure;
  replaced: number[];
} {
  if (!Array.isArray(raw)) return { labels: [], failure: "not_an_array", replaced: [] };
  if (raw.length !== PRESET_AMOUNTS.length) return { labels: [], failure: "wrong_count", replaced: [] };
  const replaced: number[] = [];
  const labels: string[] = [];
  for (const [i, item] of raw.entries()) {
    const text = typeof item === "string" ? item.trim().replace(/[.!]+$/, "").trim() : "";
    if (!text) return { labels: [], failure: "blank_label", replaced: [] };
    if (text.split(/\s+/).length > MAX_LABEL_WORDS) {
      replaced.push(i);
      labels.push(FALLBACK_LABELS[i] ?? "With Love");
    } else {
      labels.push(text);
    }
  }
  return { labels, replaced };
}

/** One line per failure, with its type, in the server logs only. */
export function logLabelFailure(failure: string, detail?: string) {
  console.warn(`[labels] generation failed type=${failure}${detail ? ` detail=${detail.slice(0, 300)}` : ""}`);
}

/**
 * Generate exactly seven donation button labels, one per preset amount,
 * escalating in energy from smallest ($10) to largest ($1,000).
 * Never throws — any failure returns no labels, so plain amounts are shown.
 */
export async function generateLabels(input: {
  title: string;
  description?: string;
  category?: string;
}): Promise<string[]> {
  try {
    // Failure simulation: only the exact value "true" has any effect.
    if (process.env["LABEL_GEN_FORCE_FAIL"] === "true") {
      throw new GatewayError("LABEL_GEN_FORCE_FAIL is on", "forced_failure");
    }
    const out = await callGateway(
      [
        {
          role: "user",
          content: `Generate exactly seven short donation button labels, maximum four words each, for a crowdfunding campaign titled ${input.title}. The labels should be emotionally resonant, culturally appropriate, celebratory in tone, and escalate in energy from the smallest to the largest amount. Return only a JSON array of seven strings with no additional text, no preamble, and no markdown formatting.`,
        },
      ],
      LABEL_TOOL,
      500,
      LABEL_TIMEOUT_MS,
    );
    if (!out || typeof out !== "object") {
      logLabelFailure("invalid_json", typeof out === "string" ? out : "empty or unparseable response");
      return [];
    }
    const result = normalizeLabels((out as { labels?: unknown }).labels);
    if (result.failure) {
      logLabelFailure(result.failure, JSON.stringify((out as { labels?: unknown }).labels ?? null));
      return [];
    }
    if (result.replaced.length) {
      console.warn(
        `[labels] replaced over-length labels type=label_too_long positions=${result.replaced.join(",")}`,
      );
    }
    return result.labels;
  } catch (err: any) {
    logLabelFailure(err instanceof GatewayError ? err.failure : "unexpected_error", err?.message);
    return [];
  }
}
