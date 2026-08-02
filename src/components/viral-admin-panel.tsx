// CASH REWARDS ARE DISABLED PENDING LEGAL REVIEW OF CHARITABLE SOLICITATION AND CONTEST LAW
// COMPLIANCE. DO NOT ENABLE cash_rewards_enabled WITHOUT SIGN-OFF.
//
// The contest/reward sections below are admin-only scaffolding. Nothing here is shown to the
// public and no payout can be written while the flag is off (enforced by a DB trigger).
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getViralSettings,
  updateViralSettings,
  getViralReviewQueue,
  decideViralReview,
  getRewardScaffolding,
  upsertSponsorContest,
} from "@/lib/viral.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export function ViralAdminPanel() {
  const qc = useQueryClient();
  const fetchSettings = useServerFn(getViralSettings);
  const saveSettings = useServerFn(updateViralSettings);
  const fetchQueue = useServerFn(getViralReviewQueue);
  const decide = useServerFn(decideViralReview);
  const fetchRewards = useServerFn(getRewardScaffolding);
  const saveContest = useServerFn(upsertSponsorContest);

  const { data: s } = useQuery({ queryKey: ["viral-settings"], queryFn: () => fetchSettings() });
  const { data: q } = useQuery({ queryKey: ["viral-queue"], queryFn: () => fetchQueue() });
  const { data: r } = useQuery({ queryKey: ["reward-scaffolding"], queryFn: () => fetchRewards() });

  const [form, setForm] = useState<Record<string, string>>({});
  const val = (k: string, fallback: number) =>
    form[k] ?? String((s?.settings as any)?.[k] ?? fallback);

  const [contest, setContest] = useState({ sponsor_name: "", budget: "", rules: "" });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader><CardTitle className="text-base">Viral thresholds &amp; anti-gaming</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {[
            ["viral_like_threshold", "Cosigns to go viral", 2000],
            ["viral_velocity_likes", "Velocity flag: cosigns", 500],
            ["viral_velocity_window_minutes", "Velocity window (minutes)", 5],
            ["like_rate_limit_per_minute", "Max cosigns per user / minute", 20],
          ].map(([key, label, fallback]) => (
            <div key={key as string}>
              <Label htmlFor={key as string}>{label as string}</Label>
              <Input
                id={key as string}
                type="number"
                value={val(key as string, fallback as number)}
                onChange={(e) => setForm((f) => ({ ...f, [key as string]: e.target.value }))}
              />
            </div>
          ))}
          <div className="sm:col-span-2">
            <Button
              onClick={async () => {
                try {
                  await saveSettings({
                    data: {
                      viral_like_threshold: Number(val("viral_like_threshold", 2000)),
                      viral_velocity_likes: Number(val("viral_velocity_likes", 500)),
                      viral_velocity_window_minutes: Number(val("viral_velocity_window_minutes", 5)),
                      like_rate_limit_per_minute: Number(val("like_rate_limit_per_minute", 20)),
                    },
                  });
                  toast.success("Settings saved");
                  qc.invalidateQueries({ queryKey: ["viral-settings"] });
                } catch (e: any) {
                  toast.error(e.message);
                }
              }}
            >
              Save settings
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Velocity review queue</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Comments that crossed the viral threshold with abnormal cosign velocity. They are not
            featured until approved here.
          </p>
          {(q?.comments ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing awaiting review.</p>
          ) : (
            (q?.comments ?? []).map((c: any) => (
              <div key={c.id} className="rounded border p-3 text-sm">
                <p className="font-medium">{c.author_name} · {c.cosign_count} cosigns</p>
                <p className="mt-1 text-muted-foreground">{c.body}</p>
                <div className="mt-2 flex gap-2">
                  <Button
                    size="sm"
                    onClick={async () => {
                      try {
                        await decide({ data: { comment_id: c.id, approve: true } });
                        toast.success("Marked viral");
                        qc.invalidateQueries({ queryKey: ["viral-queue"] });
                      } catch (e: any) { toast.error(e.message); }
                    }}
                  >
                    Approve as viral
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      try {
                        await decide({ data: { comment_id: c.id, approve: false } });
                        toast.success("Rejected");
                        qc.invalidateQueries({ queryKey: ["viral-queue"] });
                      } catch (e: any) { toast.error(e.message); }
                    }}
                  >
                    Reject
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card className="border-dashed">
        <CardHeader>
          <CardTitle className="text-base">
            Cash rewards scaffolding — {r?.enabled ? "ENABLED" : "disabled"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-xs text-muted-foreground">
            CASH REWARDS ARE DISABLED PENDING LEGAL REVIEW OF CHARITABLE SOLICITATION AND CONTEST
            LAW COMPLIANCE. Contest records saved here are never displayed publicly and no payout
            can be written while the flag is off.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="sponsor">Sponsor name</Label>
              <Input id="sponsor" value={contest.sponsor_name} onChange={(e) => setContest({ ...contest, sponsor_name: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="budget">Budget ($)</Label>
              <Input id="budget" type="number" value={contest.budget} onChange={(e) => setContest({ ...contest, budget: e.target.value })} />
            </div>
            <div>
              <Label htmlFor="rules">Official rules URL</Label>
              <Input id="rules" value={contest.rules} onChange={(e) => setContest({ ...contest, rules: e.target.value })} placeholder="https://…" />
            </div>
          </div>
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await saveContest({
                  data: {
                    sponsor_name: contest.sponsor_name,
                    budget: Number(contest.budget || 0),
                    official_rules_url: contest.rules || undefined,
                  },
                });
                toast.success("Contest saved (inactive)");
                setContest({ sponsor_name: "", budget: "", rules: "" });
                qc.invalidateQueries({ queryKey: ["reward-scaffolding"] });
              } catch (e: any) { toast.error(e.message); }
            }}
          >
            Save contest draft
          </Button>

          <div className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
            <p>Pools: {r?.pools?.length ?? 0}</p>
            <p>Payouts: {r?.payouts?.length ?? 0}</p>
            <p>Contests: {r?.contests?.length ?? 0}</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
