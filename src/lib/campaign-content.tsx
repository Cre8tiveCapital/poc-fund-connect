import type { ReactNode } from "react";

export const PRESET_CATEGORIES = [
  "Business",
  "Community",
  "Creative",
  "Education",
  "Health",
  "Emergency",
];

export const OTHER_CATEGORY = "Other";

/** Anything not in the preset list is grouped under the "Other" filter. */
export function isOtherCategory(category?: string | null) {
  return !category || !PRESET_CATEGORIES.includes(category);
}

export interface CampaignLink {
  label: string;
  url: string;
}

/** Safely read the jsonb `links` column into a typed array. */
export function parseCampaignLinks(value: unknown): CampaignLink[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (l): l is CampaignLink =>
        !!l &&
        typeof l === "object" &&
        typeof (l as any).url === "string" &&
        (l as any).url.trim().length > 0,
    )
    .map((l) => ({ label: String(l.label ?? "").trim() || l.url, url: l.url.trim() }));
}

function isSafeUrl(url: string) {
  return /^https?:\/\//i.test(url);
}

const MARKDOWN_LINK = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
const RAW_URL = /(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;

/**
 * Renders campaign text with markdown-style links and bare URLs turned into
 * clickable anchors. Everything else stays plain text.
 */
export function renderRichText(text: string): ReactNode[] {
  if (!text) return [];
  const nodes: ReactNode[] = [];
  let key = 0;

  const pushLink = (label: string, url: string) => {
    if (!isSafeUrl(url)) {
      nodes.push(<span key={key++}>{label}</span>);
      return;
    }
    nodes.push(
      <a
        key={key++}
        href={url}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="font-medium text-primary underline underline-offset-2 hover:opacity-80 break-words"
      >
        {label}
      </a>,
    );
  };

  const pushPlain = (chunk: string) => {
    if (!chunk) return;
    let last = 0;
    for (const m of chunk.matchAll(RAW_URL)) {
      const start = m.index ?? 0;
      if (start > last) nodes.push(<span key={key++}>{chunk.slice(last, start)}</span>);
      pushLink(m[1], m[1]);
      last = start + m[1].length;
    }
    if (last < chunk.length) nodes.push(<span key={key++}>{chunk.slice(last)}</span>);
  };

  let cursor = 0;
  for (const m of text.matchAll(MARKDOWN_LINK)) {
    const start = m.index ?? 0;
    pushPlain(text.slice(cursor, start));
    pushLink(m[1], m[2]);
    cursor = start + m[0].length;
  }
  pushPlain(text.slice(cursor));

  return nodes;
}
