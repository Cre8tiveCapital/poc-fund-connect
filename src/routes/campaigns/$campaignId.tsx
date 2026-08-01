import { createFileRoute, notFound } from "@tanstack/react-router";
import { useCampaign, useMyProfile } from "@/hooks/use-campaigns";
import { DonationSection } from "@/components/donation-section";
import { CommunityThread } from "@/components/community-thread";
import { ReportBadgeButton } from "@/components/report-badge-button";
import { ShareCampaign } from "@/components/share-campaign";
import { CampaignUpdates } from "@/components/campaign-updates";
import { DonorWall } from "@/components/donor-wall";
import { TeamSection } from "@/components/team-section";
import { MilestoneCelebration } from "@/components/milestone-celebration";
import { trackReferralClick } from "@/lib/growth.functions";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createDonationCheckout } from "@/lib/checkout.functions";
import { getCampaign } from "@/lib/campaigns.functions";
import { renderRichText, parseCampaignLinks } from "@/lib/campaign-content";

import { Loader2, ArrowLeft, Verified } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/campaigns/$campaignId")({
  loader: async ({ params, context }) => {
    try {
      const data = await context.queryClient.ensureQueryData({
        queryKey: ["campaign", params.campaignId],
        queryFn: () => getCampaign({ data: { id: params.campaignId } }),
      });
      return data;
    } catch {
      return null;
    }
  },
  head: ({ params, loaderData }) => {
    const url = `https://cosign.me/campaigns/${params.campaignId}`;
    if (!loaderData?.campaign) {
      return {
        meta: [
          { title: "Campaign — Cosign" },
          { name: "robots", content: "noindex" },
        ],
      };
    }
    const c = loaderData.campaign as { title: string; description: string; photo?: string | null; category?: string | null };
    const desc = (c.description || "").replace(/\s+/g, " ").trim().slice(0, 155);
    const title = `${c.title} — Cosign`;
    const meta: Array<Record<string, string>> = [
      { title },
      { name: "description", content: desc },
      { property: "og:title", content: c.title },
      { property: "og:description", content: desc },
      { property: "og:type", content: "article" },
      { property: "og:url", content: url },
      { name: "twitter:card", content: c.photo ? "summary_large_image" : "summary" },
      { name: "twitter:title", content: c.title },
      { name: "twitter:description", content: desc },
    ];
    if (c.photo) {
      meta.push({ property: "og:image", content: c.photo });
      meta.push({ name: "twitter:image", content: c.photo });
    }
    return {
      meta,
      links: [{ rel: "canonical", href: url }],
      scripts: [{
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Article",
          headline: c.title,
          description: desc,
          image: c.photo || undefined,
          url,
        }),
      }],
    };
  },
  errorComponent: ({ error }) => (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-foreground">Something went wrong</h1>
        <p className="mt-2 text-muted-foreground">{error.message}</p>
        <Link to="/browse" className="mt-4 inline-block text-primary hover:underline">Back to browse</Link>
      </div>
    </div>
  ),
  notFoundComponent: () => (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-foreground">Campaign not found</h1>
        <p className="mt-2 text-muted-foreground">This campaign may have been removed or completed.</p>
        <Link to="/browse" className="mt-4 inline-block text-primary hover:underline">Browse campaigns</Link>
      </div>
    </div>
  ),
  component: CampaignDetailPage,
});

function CampaignDetailPage() {
  const { campaignId } = Route.useParams();
  const { data, isLoading } = useCampaign(campaignId);
  const checkoutFn = useServerFn(createDonationCheckout);
  const trackClick = useServerFn(trackReferralClick);
  const [refCode, setRefCode] = useState<string | undefined>(undefined);
  const [teamMemberId, setTeamMemberId] = useState<string | undefined>(undefined);

  // Attribute the visit to whoever shared the link (and remember it for checkout).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref") ?? undefined;
    const tm = params.get("tm") ?? undefined;
    const storedRef = window.sessionStorage.getItem(`cosign_ref_${campaignId}`) ?? undefined;
    const storedTm = window.sessionStorage.getItem(`cosign_tm_${campaignId}`) ?? undefined;

    if (ref) {
      window.sessionStorage.setItem(`cosign_ref_${campaignId}`, ref);
      trackClick({ data: { code: ref } }).catch(() => {});
    }
    if (tm) window.sessionStorage.setItem(`cosign_tm_${campaignId}`, tm);
    setRefCode(ref ?? storedRef);
    setTeamMemberId(tm ?? storedTm);
  }, [campaignId, trackClick]);

  const handleCheckout = async (donationData: {
    amount: number;
    tip_amount: number;
    donor_name: string;
    donor_email: string;
    message?: string;
    is_anonymous: boolean;
    show_amount?: boolean;
  }) => {
    try {
      const { url } = await checkoutFn({
        data: {
          campaign_id: campaignId,
          ref_code: refCode,
          team_member_id: teamMemberId,
          ...donationData,
        },
      });
      // Stripe Checkout refuses to render in an iframe. Try to break out of the
      // preview frame; if cross-origin policy blocks that, open in a new tab.
      const inIframe = window.top && window.top !== window.self;
      if (inIframe) {
        try {
          window.top!.location.href = url;
        } catch {
          const win = window.open(url, "_blank", "noopener,noreferrer");
          if (!win) {
            toast.error("Please allow popups to complete checkout, or open this page in a new tab.");
          }
        }
      } else {
        window.location.href = url;
      }
    } catch (err) {
      toast.error((err as Error).message || "Could not start checkout");
    }
  };


  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  const campaign = data?.campaign;
  if (!campaign) {
    throw notFound();
  }

  return (
    <div className="min-h-screen px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <Link to="/browse" className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back to browse
        </Link>

        <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
          <div>
            {campaign.photo ? (
              <div className="w-full overflow-hidden rounded-2xl bg-muted">
                <img
                  src={campaign.photo}
                  alt={campaign.title}
                  className="block h-auto max-h-[75vh] w-full object-contain"
                />
              </div>
            ) : (
              <div className="flex aspect-video w-full items-center justify-center rounded-2xl bg-gradient-to-br from-warm-1 to-warm-2">
                <span className="text-6xl font-bold text-muted-foreground/30">{campaign.title[0]}</span>
              </div>
            )}

            {campaign.video_url && (() => {
              const url: string = campaign.video_url;
              let embed: string | null = null;
              const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|v\/))([\w-]{11})/);
              const vim = url.match(/vimeo\.com\/(\d+)/);
              if (yt) embed = `https://www.youtube.com/embed/${yt[1]}`;
              else if (vim) embed = `https://player.vimeo.com/video/${vim[1]}`;
              return embed ? (
                <div className="mt-4 aspect-video w-full overflow-hidden rounded-2xl">
                  <iframe
                    src={embed}
                    title="Campaign video"
                    className="h-full w-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : (
                <a href={url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-block text-sm text-primary underline">
                  Watch campaign video
                </a>
              );
            })()}

            {Array.isArray(campaign.gallery) && campaign.gallery.length > 0 && (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {(campaign.gallery as string[]).map((url, idx) => (
                  <a key={idx} href={url} target="_blank" rel="noopener noreferrer" className="block aspect-square overflow-hidden rounded-lg border bg-muted">
                    <img src={url} alt={`${campaign.title} photo ${idx + 1}`} className="h-full w-full object-contain transition hover:scale-105" />

                  </a>
                ))}
              </div>
            )}

            <div className="mt-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
                  {campaign.category}
                </span>
                {campaign.is_poc_verified && (
                  <span className="flex items-center gap-1 rounded-full bg-gold/10 px-3 py-1 text-xs font-medium text-gold">
                    <Verified className="h-3 w-3" /> POC-Verified
                  </span>
                )}
                {campaign.is_poc_verified && <ReportBadgeButton campaignId={campaign.id} />}
              </div>
              <h1 className="mt-3 text-2xl font-bold text-foreground sm:text-3xl">{campaign.title}</h1>
              {campaign.tagline && (
                <p className="mt-1.5 text-base font-normal text-muted-foreground">{campaign.tagline}</p>
              )}
              <p className="mt-4 whitespace-pre-wrap text-base leading-relaxed text-muted-foreground">
                {renderRichText(campaign.description)}
              </p>
              {(() => {
                const links = parseCampaignLinks((campaign as any).links);
                if (!links.length) return null;
                return (
                  <div className="mt-6 rounded-xl border bg-card p-4">
                    <h2 className="text-sm font-semibold text-card-foreground">Links</h2>
                    <ul className="mt-2 space-y-1.5">
                      {links.map((l, i) => (
                        <li key={i}>
                          <a
                            href={l.url}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            className="text-sm font-medium text-primary underline underline-offset-2 hover:opacity-80 break-words"
                          >
                            {l.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })()}
            </div>



            {(() => {
              const paid = (campaign.donations ?? []).filter(
                (d: any) => d.status === "paid",
              );
              if (paid.length === 0) return null;
              return (
                <div className="mt-10">
                  <h2 className="text-lg font-semibold text-foreground">Recent Cosigns</h2>
                  <div className="mt-4 space-y-3">
                    {paid.slice(0, 10).map((donation: any) => (
                      <div key={donation.id} className="flex items-center justify-between rounded-xl border bg-card p-3">
                        <div>
                          <p className="text-sm font-medium text-card-foreground">
                            {donation.is_anonymous ? "Anonymous" : donation.donor_name}
                          </p>
                          {donation.message && (
                            <p className="mt-0.5 text-xs text-muted-foreground">{donation.message}</p>
                          )}
                        </div>
                        <span className="text-sm font-semibold text-primary">${Number(donation.amount).toLocaleString("en-US")}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            <GrowthSections campaign={campaign} />
            <ThreadContainer campaignId={campaign.id} creatorProfileId={campaign.creator_id} />
            <ShareCampaign campaignId={campaign.id} campaignTitle={campaign.title} teamMemberId={teamMemberId} />
          </div>

          <div className="lg:sticky lg:top-24 lg:self-start space-y-4">
            <DonationSection campaign={campaign} onCheckout={handleCheckout} />
            <MilestoneCelebration
              campaignId={campaign.id}
              campaignTitle={campaign.title}
              raised={Number(campaign.amount_raised)}
              goal={Number(campaign.goal_amount)}
              milestoneReached={Number((campaign as any).milestone_reached ?? 0)}
            />
            <div className="rounded-2xl border border-dashed bg-card p-5">
              <p className="text-sm font-semibold text-foreground">Love what Cosign is doing?</p>
              <p className="mt-1 text-xs text-muted-foreground">
                We don't take a cut of donations. A small tip keeps the platform free.
              </p>
              <Link to="/support-cosign" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">
                Support Cosign →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ThreadContainer({ campaignId, creatorProfileId }: { campaignId: string; creatorProfileId: string }) {
  const { isAuthenticated } = useAuth();
  const { data: profileData } = useMyProfile();
  const isCreator = isAuthenticated && profileData?.profile?.id === creatorProfileId;
  return <CommunityThread campaignId={campaignId} isCreator={!!isCreator} />;
}

function GrowthSections({ campaign }: { campaign: any }) {
  const { isAuthenticated } = useAuth();
  const { data: profileData } = useMyProfile();
  const isCreator = isAuthenticated && profileData?.profile?.id === campaign.creator_id;
  return (
    <>
      <CampaignUpdates campaignId={campaign.id} isCreator={!!isCreator} />
      <DonorWall campaignId={campaign.id} isCreator={!!isCreator} />
      <TeamSection
        campaignId={campaign.id}
        isCreator={!!isCreator}
        allowTeam={!!campaign.allow_team}
        inviteCode={campaign.team_invite_code ?? null}
      />
    </>
  );
}
