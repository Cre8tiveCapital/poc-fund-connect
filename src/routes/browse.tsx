import { createFileRoute } from "@tanstack/react-router";
import { CampaignCard } from "@/components/campaign-card";
import { useCampaigns, type BadgeFilter } from "@/hooks/use-campaigns";
import { Input } from "@/components/ui/input";
import { ChevronDown, Loader2, Search } from "lucide-react";
import { useState, useMemo } from "react";
import { PRESET_CATEGORIES, OTHER_CATEGORY, isOtherCategory } from "@/lib/campaign-content";


export const Route = createFileRoute("/browse")({
  head: () => ({
    meta: [
      { title: "Browse Campaigns — Cosign" },
      { name: "description", content: "Browse and discover verified Black and POC-owned crowdfunding campaigns to cosign." },
      { property: "og:title", content: "Browse Campaigns — Cosign" },
      { property: "og:description", content: "Discover verified Black and POC-owned fundraisers to support." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://thecosign.app/browse" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Browse Campaigns — Cosign" },
      { name: "twitter:description", content: "Discover verified Black and POC-owned fundraisers to support." },
    ],
    links: [{ rel: "canonical", href: "https://thecosign.app/browse" }],
  }),
  component: BrowsePage,
});

const CATEGORIES = ["All", ...PRESET_CATEGORIES, OTHER_CATEGORY];

const BADGE_FILTERS: { value: BadgeFilter; label: string }[] = [
  { value: "all", label: "All Campaigns" },
  { value: "poc", label: "POC-Verified Only" },
  { value: "community", label: "Community Campaigns" },
];

type SortOption = "most-cosigned" | "newest" | "oldest";

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "most-cosigned", label: "Most Cosigned" },
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
];

function BrowsePage() {
  const [badge, setBadge] = useState<BadgeFilter>("all");
  const { data, isLoading } = useCampaigns(badge);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [sort, setSort] = useState<SortOption>("newest");

  const campaigns = useMemo(() => {
    let list = data?.campaigns ?? [];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((c) =>
        c.title.toLowerCase().includes(q) ||
        (c.tagline ?? "").toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
      );
    }
    if (category === OTHER_CATEGORY) {
      list = list.filter((c) => isOtherCategory(c.category));
    } else if (category !== "All") {
      list = list.filter((c) => c.category.toLowerCase() === category.toLowerCase());
    }
    list = [...list].sort((a, b) => {
      if (sort === "most-cosigned") {
        const byCosigns = Number(b.donor_count ?? 0) - Number(a.donor_count ?? 0);
        if (byCosigns !== 0) return byCosigns;
        return Number(b.amount_raised ?? 0) - Number(a.amount_raised ?? 0);
      }
      const aTime = new Date(a.created_at).getTime();
      const bTime = new Date(b.created_at).getTime();
      return sort === "oldest" ? aTime - bTime : bTime - aTime;
    });
    return list;
  }, [data, search, category, sort]);


  return (
    <div className="min-h-screen px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-7xl">
        <h1 className="text-3xl font-bold text-foreground">Browse Campaigns</h1>
        <p className="mt-2 text-muted-foreground">Find fundraisers to support across every category.</p>

        <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search campaigns..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="relative">
            <label className="sr-only" htmlFor="campaign-sort">Sort campaigns</label>
            <select
              id="campaign-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value as SortOption)}
              className="min-h-11 appearance-none rounded-full border border-input bg-background py-2 pl-4 pr-10 text-sm font-medium text-foreground"
            >
              {SORT_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Verification filter">
          {BADGE_FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => setBadge(f.value)}
              aria-pressed={badge === f.value}
              className={`min-h-11 rounded-full border px-4 text-sm font-medium transition-colors ${
                badge === f.value
                  ? f.value === "poc"
                    ? "border-gold bg-gold text-gold-foreground"
                    : f.value === "community"
                      ? "border-community bg-community text-community-foreground"
                      : "border-foreground bg-foreground text-background"
                  : "bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>



        <div className="mt-4 flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                category === cat
                  ? "bg-primary text-primary-foreground"
                  : "border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="mt-10 flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : campaigns.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed py-20 text-center">
            <p className="text-muted-foreground">No campaigns match your search.</p>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {campaigns.map((campaign) => (
              <CampaignCard key={campaign.id} campaign={campaign} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
