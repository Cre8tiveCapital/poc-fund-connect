import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/poc-verification")({
  head: () => ({
    meta: [
      { title: "POC Verification — Cosign" },
      { name: "description", content: "How Cosign verifies POC-owned campaigns and what the gold badge means." },
      { property: "og:title", content: "POC Verification on Cosign" },
      { property: "og:description", content: "How verification works and what the gold badge means." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://thecosign.app/poc-verification" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "POC Verification on Cosign" },
      { name: "twitter:description", content: "How verification works and what the gold badge means." },
    ],
    links: [{ rel: "canonical", href: "https://thecosign.app/poc-verification" }],
  }),
  component: PocVerificationPage,
});

function PocVerificationPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight text-foreground">POC Verification</h1>
      <div className="mt-6 space-y-4 text-muted-foreground">
        <p>Campaigns on Cosign fall into two categories:</p>
        <div className="rounded-lg border border-border/60 bg-card p-4">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-gold px-2 py-0.5 text-xs font-semibold text-gold-foreground">POC-Owned</span>
          </div>
          <p className="mt-2 text-sm">The creator self-attests that they are a Black or POC individual, and the campaign is theirs. Gold badge.</p>
        </div>
        <div className="rounded-lg border border-border/60 bg-card p-4">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-community px-2 py-0.5 text-xs font-semibold text-community-foreground">Community Campaign</span>
          </div>
          <p className="mt-2 text-sm">A campaign benefiting a Black or POC-led cause, initiative, or community, whether or not the creator themselves is POC. Green badge.</p>
        </div>
        <h2 className="pt-4 text-2xl font-semibold text-foreground">Reporting a badge</h2>
        <p>If you believe a badge has been misapplied, use the "Report Badge" button on the campaign page. Reports are reviewed by our team; three or more reports trigger an immediate hold and human review.</p>
        <h2 className="pt-4 text-2xl font-semibold text-foreground">Our commitment</h2>
        <p>We take verification seriously because trust is the entire product. Misuse damages every legitimate campaign.</p>
      </div>
    </div>
  );
}
