import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCommunitySpotlight } from "@/lib/viral.functions";
import { Flame } from "lucide-react";

export const Route = createFileRoute("/spotlight")({
  head: () => ({
    meta: [
      { title: "Community Spotlight — Cosign" },
      {
        name: "description",
        content:
          "The comments moving the Cosign community — viral messages of support from across every campaign.",
      },
      { property: "og:title", content: "Community Spotlight — Cosign" },
      {
        property: "og:description",
        content: "Viral messages of support from across every Cosign campaign.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://thecosign.app/spotlight" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Community Spotlight — Cosign" },
      {
        name: "twitter:description",
        content: "Viral messages of support from across every Cosign campaign.",
      },
    ],
    links: [{ rel: "canonical", href: "https://thecosign.app/spotlight" }],
  }),
  component: SpotlightPage,
});

function SpotlightPage() {
  const fetchSpotlight = useServerFn(getCommunitySpotlight);
  const { data, isLoading } = useQuery({
    queryKey: ["community-spotlight"],
    queryFn: () => fetchSpotlight(),
  });
  const comments = data?.comments ?? [];

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 pb-24 sm:px-6 sm:py-16">
      <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
        <Flame className="h-7 w-7 text-primary" /> Community Spotlight
      </h1>
      <p className="mt-3 text-muted-foreground">
        The comments moving this community — messages that went viral across Cosign campaigns.
      </p>

      {isLoading && <p className="mt-8 text-sm text-muted-foreground">Loading…</p>}

      {!isLoading && comments.length === 0 && (
        <p className="mt-8 rounded-2xl border bg-card p-6 text-sm text-muted-foreground">
          No viral comments yet. Keep cosigning the messages that move you — the ones the community
          rallies behind land here.
        </p>
      )}

      <div className="mt-8 space-y-4">
        {comments.map((c) => (
          <article key={c.id} className="rounded-2xl border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-card-foreground">{c.author_name}</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">
                <Flame className="h-3 w-3" /> Viral · {c.cosign_count} cosigns
              </span>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{c.body}</p>
            <Link
              to="/campaigns/$campaignId"
              params={{ campaignId: c.campaign_id }}
              className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline"
            >
              {c.campaign_title} →
            </Link>
          </article>
        ))}
      </div>
    </div>
  );
}
