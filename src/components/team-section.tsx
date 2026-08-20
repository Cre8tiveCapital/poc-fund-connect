import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getTeam, setTeamMode, getMyTeamMembership } from "@/lib/growth.functions";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Users, Copy } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";

export function TeamSection({
  campaignId,
  isCreator,
  allowTeam,
  inviteCode,
}: {
  campaignId: string;
  isCreator: boolean;
  allowTeam: boolean;
  inviteCode: string | null;
}) {
  const { isAuthenticated } = useAuth();
  const fetchTeam = useServerFn(getTeam);
  const fetchMine = useServerFn(getMyTeamMembership);
  const toggleTeam = useServerFn(setTeamMode);
  const qc = useQueryClient();
  const [invite, setInvite] = useState(inviteCode);

  const { data } = useQuery({
    queryKey: ["team", campaignId],
    queryFn: () => fetchTeam({ data: { campaign_id: campaignId } }),
    enabled: allowTeam,
  });
  const { data: mine } = useQuery({
    queryKey: ["my-team-membership", campaignId],
    queryFn: () => fetchMine({ data: { campaign_id: campaignId } }),
    enabled: allowTeam && isAuthenticated,
  });

  const members = data?.members ?? [];
  const origin = typeof window !== "undefined" ? window.location.origin : "https://thecosign.app";
  const inviteUrl = invite ? `${origin}/join-team/${invite}` : null;

  const enable = async (next: boolean) => {
    try {
      const res = await toggleTeam({ data: { campaign_id: campaignId, allow_team: next } });
      setInvite(res.invite_code);
      toast.success(next ? "Team fundraising enabled" : "Team fundraising turned off");
      qc.invalidateQueries({ queryKey: ["campaign", campaignId] });
    } catch (e) {
      toast.error((e as Error).message || "Could not update team settings");
    }
  };

  if (!allowTeam && !isCreator) return null;

  return (
    <section className="mt-10 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <h2 className="flex min-w-0 items-center gap-2 text-base font-semibold text-card-foreground sm:text-lg">
          <Users className="h-4 w-4 text-primary" /> Team fundraising
        </h2>
        {isCreator && (
          <Button size="sm" variant="outline" onClick={() => enable(!allowTeam)}>
            {allowTeam ? "Turn off" : "Enable team mode"}
          </Button>
        )}
      </div>

      {!allowTeam ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Let supporters raise alongside you with their own page, goal, and referral link.
        </p>
      ) : (
        <>
          {isCreator && inviteUrl && (
            <div className="mt-3">
              <p className="text-xs text-muted-foreground">Invite link — share this with people who want to raise with you.</p>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <Input readOnly value={inviteUrl} className="text-xs" />
                <Button
                  size="sm"
                  variant="outline"
                  className="min-h-11 shrink-0 gap-1"
                  onClick={() => {
                    navigator.clipboard.writeText(inviteUrl);
                    toast.success("Invite link copied");
                  }}
                >
                  <Copy className="h-3.5 w-3.5" /> Copy
                </Button>
              </div>
            </div>
          )}

          {!isCreator && !mine?.member && invite && (
            <Link to="/join-team/$inviteCode" params={{ inviteCode: invite }} className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">
              Join the team and raise with your own page →
            </Link>
          )}

          {mine?.member && (
            <Link to="/team/$memberId" params={{ memberId: mine.member.id }} className="mt-3 inline-block text-sm font-medium text-primary hover:underline">
              Go to your team page →
            </Link>
          )}

          <div className="mt-4 space-y-3">
            {members.length === 0 && (
              <p className="text-xs text-muted-foreground">No team members yet — be the first.</p>
            )}
            {members.map((m) => {
              const goal = Number(m.personal_goal ?? 0);
              const raised = Number(m.personal_raised ?? 0);
              const pct = goal > 0 ? Math.min(Math.round((raised / goal) * 100), 100) : 0;
              return (
                <Link
                  key={m.id}
                  to="/team/$memberId"
                  params={{ memberId: m.id }}
                  className="block rounded-xl border bg-background p-3 transition hover:bg-accent sm:p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      {m.avatar_url ? (
                        <img src={m.avatar_url} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover sm:h-9 sm:w-9" />
                      ) : (
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary sm:h-9 sm:w-9">
                          {(m.display_name ?? "?")[0]}
                        </span>
                      )}
                      <span className="truncate text-sm font-medium text-foreground">{m.display_name}</span>
                    </div>
                    <span className="text-sm font-semibold text-primary">
                      ${raised.toLocaleString("en-US")}
                      {goal > 0 && <span className="text-xs font-normal text-muted-foreground"> / ${goal.toLocaleString("en-US")}</span>}
                    </span>
                  </div>
                  {goal > 0 && <Progress value={pct} className="mt-2 h-1.5" />}
                </Link>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
