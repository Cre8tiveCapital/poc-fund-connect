import { createFileRoute } from "@tanstack/react-router";
import { CampaignCard } from "@/components/campaign-card";
import { HeroSection, StatsSection } from "@/components/hero-section";
import { useCampaigns } from "@/hooks/use-campaigns";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Loader2 } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Cosign — Back Black & POC-Owned Campaigns" },
      { name: "description", content: "Every donation is a public cosign. Browse and back verified Black and POC-owned fundraisers." },
      { property: "og:title", content: "Cosign — Back Black & POC-Owned Campaigns" },
      { property: "og:description", content: "Every donation is a public cosign of verified Black and POC-owned campaigns." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://thecosign.app/" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Cosign — Back Black & POC-Owned Campaigns" },
      { name: "twitter:description", content: "Every donation is a public cosign of verified Black and POC-owned campaigns." },
    ],
    links: [{ rel: "canonical", href: "https://thecosign.app/" }],
  }),
  component: HomePage,
});

function HomePage() {
  const { data, isLoading } = useCampaigns();
  const campaigns = data?.campaigns?.slice(0, 6) ?? [];

  return (
    <div className="min-h-screen">
      <HeroSection />
      <StatsSection />

      <section className="px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="text-2xl font-bold text-foreground sm:text-3xl">Featured Campaigns</h2>
              <p className="mt-1 text-muted-foreground">Discover and support verified community fundraisers.</p>
            </div>
            <Link to="/browse" className="hidden sm:block">
              <Button variant="ghost" className="gap-1">View all <ArrowRight className="h-4 w-4" /></Button>
            </Link>
          </div>

          {isLoading ? (
            <div className="mt-10 flex items-center justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : campaigns.length === 0 ? (
            <div className="mt-10 rounded-2xl border border-dashed py-20 text-center">
              <p className="text-muted-foreground">No campaigns yet. Be the first to start one!</p>
              <Link to="/create-campaign" className="mt-4 inline-block">
                <Button>Start a Campaign</Button>
              </Link>
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {campaigns.map((campaign) => (
                <CampaignCard key={campaign.id} campaign={campaign} />
              ))}
            </div>
          )}

          <div className="mt-8 text-center sm:hidden">
            <Link to="/browse">
              <Button variant="ghost" className="gap-1">View all campaigns <ArrowRight className="h-4 w-4" /></Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
