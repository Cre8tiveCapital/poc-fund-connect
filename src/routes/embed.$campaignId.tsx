import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getCampaign } from "@/lib/campaigns.functions";
import { Progress } from "@/components/ui/progress";
import { Loader2 } from "lucide-react";

export const Route = createFileRoute("/embed/$campaignId")({
  head: () => ({
    meta: [
      { title: "Cosign campaign widget" },
      { name: "description", content: "Embeddable Cosign campaign progress widget." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Cosign campaign widget" },
      { property: "og:description", content: "Embeddable Cosign campaign progress widget." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EmbedWidget,
});

function EmbedWidget() {
  const { campaignId } = Route.useParams();
  const fetchCampaign = useServerFn(getCampaign);
  const { data, isLoading } = useQuery({
    queryKey: ["embed-campaign", campaignId],
    queryFn: () => fetchCampaign({ data: { id: campaignId } }),
  });

  if (isLoading) {
    return (
      <div className="flex h-[240px] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  const c = data?.campaign as any;
  if (!c) return <div className="p-4 text-sm text-muted-foreground">Campaign unavailable.</div>;

  const raised = Number(c.amount_raised);
  const goal = Number(c.goal_amount);
  const pct = goal > 0 ? Math.min(Math.round((raised / goal) * 100), 100) : 0;

  return (
    <a
      href={`/campaigns/${campaignId}`}
      target="_top"
      className="block rounded-2xl border bg-card p-4 no-underline"
    >
      <div className="flex gap-3">
        {c.photo && (
          <img src={c.photo} alt="" className="h-20 w-20 shrink-0 rounded-xl bg-muted object-cover" />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-card-foreground">{c.title}</p>
          {c.tagline && <p className="truncate text-xs text-muted-foreground">{c.tagline}</p>}
          <p className="mt-2 text-lg font-bold text-primary">
            ${raised.toLocaleString("en-US")}
            <span className="ml-1 text-xs font-normal text-muted-foreground">
              of ${goal.toLocaleString("en-US")}
            </span>
          </p>
          <Progress value={pct} className="mt-2 h-1.5" />
          <p className="mt-2 text-xs font-medium text-primary">Cosign this campaign →</p>
        </div>
      </div>
    </a>
  );
}
