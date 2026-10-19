import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getTeamMemberPage, updateTeamMemberPage, getMyTeamMembership } from "@/lib/growth.functions";
import { createDonationCheckout } from "@/lib/checkout.functions";
import { DonationSection } from "@/components/donation-section";
import { ShareCampaign } from "@/components/share-campaign";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Loader2, ArrowLeft } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/team/$memberId")({
  head: () => ({
    meta: [
      { title: "Team fundraiser — Cosign" },
      { name: "description", content: "Back a personal fundraising page supporting a verified Cosign community campaign." },
      { property: "og:title", content: "Team fundraiser on Cosign" },
      { property: "og:description", content: "Back a personal fundraising page supporting a community campaign." },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TeamMemberPage,
});

function TeamMemberPage() {
  const { memberId } = Route.useParams();
  const fetchPage = useServerFn(getTeamMemberPage);
  const fetchMine = useServerFn(getMyTeamMembership);
  const updatePage = useServerFn(updateTeamMemberPage);
  const checkoutFn = useServerFn(createDonationCheckout);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["team-member", memberId],
    queryFn: () => fetchPage({ data: { member_id: memberId } }),
  });

  const member = data?.member;
  const campaign = data?.campaign as any;

  const { data: mine } = useQuery({
    queryKey: ["my-team-membership", member?.campaign_id],
    queryFn: () => fetchMine({ data: { campaign_id: member!.campaign_id } }),
    enabled: !!member?.campaign_id,
  });
  const isOwner = !!mine?.member && mine.member.id === memberId;

  const [editing, setEditing] = useState(false);
  const [goal, setGoal] = useState("");
  const [message, setMessage] = useState("");

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!member || !campaign) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4 text-center">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Page not found</h1>
          <Link to="/browse" className="mt-4 inline-block text-primary hover:underline">Browse campaigns</Link>
        </div>
      </div>
    );
  }

  const raised = Number(member.personal_raised ?? 0);
  const personalGoal = Number(member.personal_goal ?? 0);
  const pct = personalGoal > 0 ? Math.min(Math.round((raised / personalGoal) * 100), 100) : 0;

  const handleCheckout = async (donationData: {
    amount: number;
    tip_percent: number;
    donor_name: string;
    donor_email: string;
    message?: string;
    is_anonymous: boolean;
    show_amount?: boolean;
  }) => {
    try {
      const { url } = await checkoutFn({
        data: { return_origin: window.location.origin, campaign_id: campaign.id, team_member_id: memberId, ...donationData },
      });
      const inIframe = window.top && window.top !== window.self;
      if (inIframe) {
        try {
          if (window.top) window.top.location.href = url;
        } catch {
          window.open(url, "_blank", "noopener,noreferrer");
        }
      } else {
        window.location.href = url;
      }
    } catch (err) {
      toast.error((err as Error).message || "Could not start checkout");
    }
  };

  const save = async () => {
    try {
      await updatePage({
        data: {
          member_id: memberId,
          personal_message: message.trim() || undefined,
          personal_goal: goal ? Number(goal) : null,
        },
      });
      toast.success("Page updated");
      setEditing(false);
      refetch();
    } catch (e) {
      toast.error((e as Error).message || "Could not save");
    }
  };

  return (
    <div className="min-h-screen px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <Link
          to="/campaigns/$campaignId"
          params={{ campaignId: campaign.id }}
          className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Main campaign: {campaign.title}
        </Link>

        <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
          <div>
            <div className="flex items-center gap-3">
              {member.avatar_url ? (
                <img src={member.avatar_url} alt="" className="h-14 w-14 rounded-full object-cover" />
              ) : (
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-lg font-bold text-primary">
                  {(member.display_name ?? "?")[0]}
                </span>
              )}
              <div>
                <h1 className="text-2xl font-bold text-foreground">{member.display_name} is raising for {campaign.title}</h1>
                <p className="text-sm text-muted-foreground">Every cosign here counts toward the main campaign too.</p>
              </div>
            </div>

            <div className="mt-6 rounded-2xl border bg-card p-5">
              <div className="flex items-end justify-between">
                <p className="text-2xl font-bold text-primary">${raised.toLocaleString("en-US")}</p>
                {personalGoal > 0 && (
                  <p className="text-sm text-muted-foreground">of ${personalGoal.toLocaleString("en-US")} personal goal</p>
                )}
              </div>
              {personalGoal > 0 && <Progress value={pct} className="mt-3 h-2" />}
            </div>

            {member.personal_message && (
              <p className="mt-6 whitespace-pre-wrap text-base leading-relaxed text-muted-foreground">
                {member.personal_message}
              </p>
            )}

            {isOwner && (
              <div className="mt-6 rounded-2xl border border-dashed bg-card p-5">
                {editing ? (
                  <div className="space-y-3">
                    <div>
                      <Label htmlFor="pgoal">Personal goal</Label>
                      <Input id="pgoal" type="number" min="1" value={goal} onChange={(e) => setGoal(e.target.value)} />
                    </div>
                    <div>
                      <Label htmlFor="pmsg">Your message</Label>
                      <Textarea id="pmsg" rows={4} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={save}>Save</Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setGoal(personalGoal ? String(personalGoal) : "");
                      setMessage(member.personal_message ?? "");
                      setEditing(true);
                    }}
                  >
                    Edit your page
                  </Button>
                )}
              </div>
            )}

            <ShareCampaign campaignId={campaign.id} campaignTitle={campaign.title} teamMemberId={memberId} />
          </div>

          <div className="lg:sticky lg:top-24 lg:self-start space-y-4">
            <DonationSection campaign={campaign} onCheckout={handleCheckout} />
          </div>
        </div>
      </div>
    </div>
  );
}
