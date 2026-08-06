// Server-only AI helpers for content moderation and donation-label generation.
// Uses the Lovable AI Gateway. Never import this from client code.

const GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";
const MODEL = "google/gemini-3.6-flash";

type ChatMessage = { role: "system" | "user"; content: unknown };

async function callGateway(
  messages: ChatMessage[],
  schemaTool?: Record<string, unknown>,
  maxTokens?: number,
) {
  const apiKey = process.env.LOVABLE_API_KEY;
  if (!apiKey) throw new Error("Missing LOVABLE_API_KEY");

  const body: Record<string, unknown> = { model: MODEL, messages };
  if (maxTokens) body.max_tokens = maxTokens;
  if (schemaTool) {
    body.tools = [{ type: "function", function: schemaTool }];
    body.tool_choice = { type: "function", function: { name: schemaTool.name } };
  }

  const res = await fetch(GATEWAY, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (res.status === 429) throw new Error("AI rate limit reached. Please try again shortly.");
  if (res.status === 402) throw new Error("AI credits exhausted. Add credits in Settings → Plans & credits.");
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`AI request failed [${res.status}]: ${text.slice(0, 400)}`);
  }

  const json: any = await res.json();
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

/** The seven preset donation amounts, smallest to largest. */
export const PRESET_AMOUNTS = [10, 25, 50, 100, 250, 500, 1000] as const;

/** Neutral fallbacks used when a generated label fails moderation, or the AI call fails. */
export const FALLBACK_LABELS = [
  "With Love",
  "Community First",
  "In Solidarity",
  "Together We Rise",
  "For the Culture",
  "Unstoppable",
  "All In",
];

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

/**
 * Generate exactly seven donation button labels, one per preset amount,
 * escalating in energy from smallest ($10) to largest ($1,000).
 * Never throws — falls back to the neutral label set.
 */
export async function generateLabels(input: {
  title: string;
  description?: string;
  category?: string;
}): Promise<string[]> {
  try {
    const out = await callGateway(
      [
        {
          role: "system",
          content: `You write donation button labels for Cosign, where every donation is a public endorsement — a "cosign".
Generate exactly seven short donation button labels (maximum four words each) for the campaign described by the user.
The labels must be emotionally resonant, culturally appropriate, celebratory in tone, and escalate in energy from the smallest to the largest amount.
They map in order to these amounts: $10, $25, $50, $100, $250, $500, $1,000.
Warm, plainspoken, culturally grounded — never corporate, never charity-pity language. No ending punctuation.`,
        },
        {
          role: "user",
          content: `Campaign title: ${input.title}${input.category ? `\nCategory: ${input.category}` : ""}${
            input.description ? `\nDescription: ${input.description.slice(0, 1200)}` : ""
          }`,
        },
      ],
      LABEL_TOOL,
    );
    const labels: unknown = out && typeof out === "object" ? (out as any).labels : null;
    if (!Array.isArray(labels)) return [];
    const cleaned = labels
      .map((l) => String(l).trim().replace(/[.!]+$/, ""))
      .filter(Boolean)
      .slice(0, 7);
    // Partial results are padded so the seven positions always line up with the amounts.
    return cleaned.length === 7
      ? cleaned
      : cleaned.length === 0
        ? []
        : Array.from({ length: 7 }, (_, i) => cleaned[i] ?? FALLBACK_LABELS[i]);
  } catch (err: any) {
    // Section 1: never surface an error to the creator — fall back to amounts only.
    console.warn("[labels] generation failed:", err?.message);
    return [];
  }
}

