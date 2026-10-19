import { Link } from "@tanstack/react-router";
import { Progress } from "@/components/ui/progress";
import { fundingProgress } from "@/lib/funding-progress";
import { Badge } from "@/components/ui/badge";
import { Verified, Users } from "lucide-react";

interface CampaignCardProps {
  campaign: {
    id: string;
    title: string;
    tagline?: string | null;
    description: string;

    goal_amount: number;
    amount_raised: number;
    category: string;
    photo?: string | null;
    donor_count: number;
    is_poc_verified: boolean;
    community_campaign?: boolean | null;

    creator?: {
      name?: string | null;
      is_poc_verified?: boolean;
    } | null;
  };
}

export function CampaignCard({ campaign }: CampaignCardProps) {
  const progress = fundingProgress(Number(campaign.amount_raised), Number(campaign.goal_amount));

  return (
    <Link
      to="/campaigns/$campaignId"
      params={{ campaignId: campaign.id }}
      className="group flex flex-col overflow-hidden rounded-2xl border bg-card transition-all hover:shadow-lg hover:shadow-primary/5"
    >
      <div className="relative overflow-hidden bg-muted">
        {campaign.photo ? (
          <img
            src={campaign.photo}
            alt={campaign.title}
            className="block h-auto w-full bg-muted object-contain object-center transition-transform duration-500 group-hover:scale-[1.02]"
            loading="lazy"
          />
        ) : (
          <div className="flex aspect-[4/3] w-full items-center justify-center bg-gradient-to-br from-warm-1 to-warm-2">
            <span className="text-3xl font-bold sm:text-4xl text-muted-foreground/30">{campaign.title[0]}</span>
          </div>
        )}
        {campaign.is_poc_verified ? (
          <Badge className="absolute left-3 top-3 gap-1 border-0 bg-gold/90 text-gold-foreground backdrop-blur-sm">
            <Verified className="h-3 w-3" />
            POC-Owned
          </Badge>
        ) : campaign.community_campaign ? (
          <Badge className="absolute left-3 top-3 gap-1 border-0 bg-community/90 text-community-foreground backdrop-blur-sm">
            <Users className="h-3 w-3" />
            Community Campaign
          </Badge>
        ) : null}

        <span className="absolute right-3 top-3 rounded-full bg-background/80 px-2.5 py-1 text-xs font-medium backdrop-blur-sm">
          {campaign.category}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <h3 className="line-clamp-2 text-[15px] font-semibold leading-tight text-card-foreground sm:text-base">
          {campaign.title}
        </h3>
        {campaign.tagline && (
          <p className="mt-1 line-clamp-1 text-sm font-normal text-muted-foreground/90">
            {campaign.tagline}
          </p>
        )}

        <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">
          {campaign.description}
        </p>

        <div className="mt-4 space-y-2">
          <Progress value={progress.value} className="h-1.5" />
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-primary">${Number(campaign.amount_raised).toLocaleString()}</span>
            <span className="text-muted-foreground">of ${Number(campaign.goal_amount).toLocaleString()}</span>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
          <span>{progress.label}% funded</span>
          <span>{campaign.donor_count} donor{campaign.donor_count !== 1 ? "s" : ""}</span>
        </div>
      </div>
    </Link>
  );
}
