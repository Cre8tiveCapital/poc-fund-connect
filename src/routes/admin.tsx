import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  isAdmin, adminOverview, adminRunPayouts, adminRetryPayoutError,
  adminSetCampaignStatus, adminRemoveBadge, adminRestoreBadge, adminDismissBadgeReports,
} from "@/lib/admin.functions";
import {
  adminListNominations, adminApproveGrant, adminRejectNomination,
  adminUpdateSettings, adminSetProfileFlags,
} from "@/lib/putitonme.functions";
import {
  adminModerationQueue, adminModerationDecision, adminModerationAnalytics, adminFlaggedAccounts,
  adminListAppeals, adminDecideAppeal,
} from "@/lib/moderation.functions";

import { ViralAdminPanel } from "@/components/viral-admin-panel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/use-auth";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2, FlaskConical, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [
    { title: "Admin — Cosign" },
    { name: "description", content: "Cosign administration, campaign moderation and rapid-cosign review." },
    { property: "og:title", content: "Admin — Cosign" },
    { property: "og:description", content: "Cosign administration, campaign moderation and rapid-cosign review." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex, nofollow" },
  ] }),
  component: AdminPage,
  notFoundComponent: () => (
    <div className="flex min-h-screen items-center justify-center">
      <p className="text-muted-foreground">Not found</p>
    </div>
  ),
});

function AdminPage() {
  const { isAuthenticated, loading } = useAuth();
  const checkAdmin = useServerFn(isAdmin);
  const { data: adm, isLoading: aLoading } = useQuery({
    queryKey: ["is-admin"], queryFn: () => checkAdmin(), enabled: isAuthenticated,
  });
  if (loading || (isAuthenticated && aLoading)) {
    return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }
  if (!isAuthenticated || !adm?.isAdmin) throw notFound();
  return <AdminInner />;
}

function AdminInner() {
  const overviewFn = useServerFn(adminOverview);
  const nomsFn = useServerFn(adminListNominations);
  const approveFn = useServerFn(adminApproveGrant);
  const rejectFn = useServerFn(adminRejectNomination);
  const settingsFn = useServerFn(adminUpdateSettings);
  const flagsFn = useServerFn(adminSetProfileFlags);
  const payoutsFn = useServerFn(adminRunPayouts);
  const retryFn = useServerFn(adminRetryPayoutError);
  const setStatusFn = useServerFn(adminSetCampaignStatus);
  const removeBadgeFn = useServerFn(adminRemoveBadge);
  const restoreBadgeFn = useServerFn(adminRestoreBadge);
  const dismissReportsFn = useServerFn(adminDismissBadgeReports);
  const modQueueFn = useServerFn(adminModerationQueue);
  const modDecideFn = useServerFn(adminModerationDecision);
  const appealsFn = useServerFn(adminListAppeals);
  const appealDecideFn = useServerFn(adminDecideAppeal);
  const modAnalyticsFn = useServerFn(adminModerationAnalytics);
  const flaggedFn = useServerFn(adminFlaggedAccounts);
  const qc = useQueryClient();

  const { data } = useQuery({ queryKey: ["admin-overview"], queryFn: () => overviewFn() });
  const { data: noms } = useQuery({ queryKey: ["admin-noms"], queryFn: () => nomsFn() });
  const { data: mod } = useQuery({ queryKey: ["admin-moderation"], queryFn: () => modQueueFn() });
  const { data: appealsData } = useQuery({ queryKey: ["admin-appeals"], queryFn: () => appealsFn() });
  const { data: modStats } = useQuery({ queryKey: ["admin-mod-analytics"], queryFn: () => modAnalyticsFn() });
  const { data: flagged } = useQuery({ queryKey: ["admin-flagged"], queryFn: () => flaggedFn() });



  if (!data) return <div className="p-8"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  const inv = () => {
    qc.invalidateQueries({ queryKey: ["admin-overview"] });
    qc.invalidateQueries({ queryKey: ["admin-noms"] });
    qc.invalidateQueries({ queryKey: ["admin-moderation"] });
    qc.invalidateQueries({ queryKey: ["admin-appeals"] });
    qc.invalidateQueries({ queryKey: ["admin-mod-analytics"] });
    qc.invalidateQueries({ queryKey: ["admin-flagged"] });
  };


  const toggle = async (key: "nominations_enabled" | "put_it_on_me_page_enabled", value: boolean) => {
    await settingsFn({ data: { [key]: value } }); toast.success("Updated"); inv();
  };

  const runPayouts = async () => {
    try { const r = await payoutsFn(); toast.success(`Processed ${r.processed} · skipped ${r.skippedNoStripe} (no Stripe) · failed ${r.failed}`); inv(); }
    catch (e: any) { toast.error(e.message); }
  };

  const reportedCampaigns = [...(data.campaigns ?? [])]
    .filter((c: any) => c.report_count > 0)
    .sort((a: any, b: any) => b.report_count - a.report_count);

  return (
    <div className="min-h-screen px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-bold text-foreground">Admin</h1>
          <Link to="/admin/test-suite">
            <Button variant="outline" size="sm" className="gap-1"><FlaskConical className="h-4 w-4" /> Test Suite</Button>
          </Link>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-5">
          <Stat label="Donations" value={money(data.totalDonations ?? 0)} />
          <Stat label="Tips" value={money(data.totalTips ?? 0)} />
          <Stat label="Fund Balance" value={money(data.settings?.fund_balance ?? 0)} />
          <Stat label="Grants Awarded" value={money(data.settings?.fund_total_granted ?? 0)} />
          <Stat label="Payouts Sent" value={`$${data.paidOut.toFixed(2)}`} />
        </div>

        <Tabs defaultValue="analytics" className="mt-6">
          <TabsList className="flex h-auto flex-wrap gap-1">
            <TabsTrigger value="analytics">Referrals</TabsTrigger>
            <TabsTrigger value="campaigns">Campaigns</TabsTrigger>
            <TabsTrigger value="reports">Badge Reports</TabsTrigger>
            <TabsTrigger value="users">Users</TabsTrigger>
            <TabsTrigger value="fund">Put It On Me</TabsTrigger>
            <TabsTrigger value="founding">Founding</TabsTrigger>
            <TabsTrigger value="moderation">
              Moderation{mod?.queue?.length ? ` (${mod.queue.length})` : ""}
            </TabsTrigger>
            <TabsTrigger value="appeals">Appeals</TabsTrigger>
            <TabsTrigger value="viral">Viral</TabsTrigger>
            <TabsTrigger value="errors">Payout Errors</TabsTrigger>


          </TabsList>

          <TabsContent value="analytics" className="mt-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Stat label="Paid Out" value={`$${data.paidOut.toFixed(2)}`} />
              <Stat label="Pending Payout" value={`$${data.pending.toFixed(2)}`} />
              <Stat label="Active Codes" value={String(data.activeCodes)} />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <Card><CardHeader><CardTitle className="text-base">Top by Earnings</CardTitle></CardHeader><CardContent>
                <List rows={data.topByEarnings.map((r: any) => ({ label: r.name, value: `$${r.amount.toFixed(2)}` }))} />
              </CardContent></Card>
              <Card><CardHeader><CardTitle className="text-base">Top by Volume</CardTitle></CardHeader><CardContent>
                <List rows={data.topByVolume.map((r: any) => ({ label: r.name, value: `$${r.amount.toFixed(0)}` }))} />
              </CardContent></Card>
            </div>
            <Card><CardHeader><CardTitle className="text-base">Referral Events / Month</CardTitle></CardHeader><CardContent>
              <MonthChart rows={data.monthlyEvents} />
            </CardContent></Card>
            <Card><CardContent className="pt-6">
              <Button onClick={runPayouts}>Run Monthly Payouts</Button>
              <p className="mt-2 text-xs text-muted-foreground">Sends real Stripe transfers for users with ≥ $10 unpaid + connected Stripe.</p>
            </CardContent></Card>
          </TabsContent>

          <TabsContent value="campaigns" className="mt-6">
            <Card><CardContent className="pt-6">
              <div className="space-y-2">
                {data.campaigns.map((c: any) => (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm">
                    <div className="flex-1 min-w-0">
                      <p className="truncate font-medium">{c.title}</p>
                      <p className="text-xs text-muted-foreground">
                        by {c.creator_name} · {money(c.amount_raised)} raised · reports: {c.report_count} · {c.is_poc_verified ? "POC ✓" : "no POC"}
                      </p>
                    </div>
                    <span className="rounded bg-muted px-2 py-0.5 text-xs">{c.status}</span>
                    {c.is_poc_verified && (
                      <Button size="sm" variant="ghost" onClick={async () => {
                        await removeBadgeFn({ data: { campaign_id: c.id } }); toast.success("Badge removed"); inv();
                      }}>Remove badge</Button>
                    )}
                    {c.status === "active" ? (
                      <Button size="sm" variant="outline" onClick={async () => {
                        await setStatusFn({ data: { campaign_id: c.id, status: "suspended" } }); toast.success("Suspended"); inv();
                      }}>Suspend</Button>
                    ) : (
                      <Button size="sm" variant="outline" onClick={async () => {
                        await setStatusFn({ data: { campaign_id: c.id, status: "active" } }); toast.success("Reactivated"); inv();
                      }}>Reactivate</Button>
                    )}
                  </div>
                ))}
              </div>
            </CardContent></Card>
          </TabsContent>

          <TabsContent value="reports" className="mt-6">
            <Card><CardContent className="pt-6">
              {reportedCampaigns.length === 0 ? (
                <p className="text-sm text-muted-foreground">No reported campaigns.</p>
              ) : (
                <div className="space-y-2">
                  {reportedCampaigns.map((c: any) => (
                    <div key={c.id} className="rounded border p-3 text-sm">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-medium">
                            {c.title}{" "}
                            <span className="text-xs font-normal text-muted-foreground">
                              {c.is_poc_verified
                                ? "· POC-Owned"
                                : c.community_campaign
                                  ? "· Community Campaign"
                                  : c.moderation_status === "badge_removed"
                                    ? "· badge removed"
                                    : ""}
                            </span>
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {c.report_count} open reports · status {c.status}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {(c.is_poc_verified || c.community_campaign) && (
                            <Button size="sm" variant="ghost" onClick={async () => {
                              await removeBadgeFn({ data: { campaign_id: c.id } }); toast.success("Badge removed and creator notified"); inv();
                            }}>Remove badge</Button>
                          )}
                          {c.moderation_status === "badge_removed" && (
                            <Button size="sm" variant="ghost" onClick={async () => {
                              await restoreBadgeFn({ data: { campaign_id: c.id, badge: "poc" } }); toast.success("Badge restored"); inv();
                            }}>Restore POC badge</Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={async () => {
                            await dismissReportsFn({ data: { campaign_id: c.id } }); toast.success("Reports dismissed"); inv();
                          }}>Dismiss reports</Button>
                          <Button size="sm" variant="outline" onClick={async () => {
                            await setStatusFn({ data: { campaign_id: c.id, status: "suspended" } }); toast.success("Suspended"); inv();
                          }}>Suspend</Button>
                        </div>
                      </div>
                      {c.reports?.length > 0 && (
                        <ul className="mt-2 space-y-1 border-t pt-2 text-xs text-muted-foreground">
                          {c.reports.map((r: any) => (
                            <li key={r.id}>
                              <span className="font-medium text-foreground">{r.reason}</span>
                              {r.note ? ` — ${r.note}` : ""}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>

              )}
            </CardContent></Card>
          </TabsContent>

          <TabsContent value="users" className="mt-6">
            <Card><CardContent className="pt-6">
              <div className="space-y-2">
                {data.profiles.map((p: any) => {
                  const earnings = data.topByEarnings.find((r: any) => r.user_id === p.user_id)?.amount ?? 0;
                  return (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm">
                      <div className="flex-1 min-w-0">
                        <p className="truncate font-medium">{p.name ?? "Unnamed"}</p>
                        <p className="text-xs text-muted-foreground">
                          role: {p.role} · founding: {p.founding_cosigner ? "yes" : "no"} · earned ${Number(earnings).toFixed(2)}
                        </p>
                      </div>
                      {p.stripe_account_id ? (
                        <span className="flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800"><ShieldCheck className="h-3 w-3" /> Stripe</span>
                      ) : (
                        <span className="rounded bg-muted px-2 py-0.5 text-xs">No Stripe</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </CardContent></Card>
          </TabsContent>

          <TabsContent value="fund" className="mt-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Stat label="Fund Balance" value={money(data.settings?.fund_balance ?? 0)} />
              <Stat label="Total Contributed" value={money(data.settings?.fund_total_contributed ?? 0)} />
              <Stat label="Total Granted" value={money(data.settings?.fund_total_granted ?? 0)} />
            </div>
            <Card><CardContent className="space-y-3 pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Enable Nomination Form</p>
                  <p className="text-xs text-muted-foreground">Shows nomination UI to designated nominators.</p>
                </div>
                <Switch checked={!!data.settings?.nominations_enabled} onCheckedChange={(v) => toggle("nominations_enabled", v)} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium">Publish /put-it-on-me page</p>
                  <p className="text-xs text-muted-foreground">When off, non-admins get 404.</p>
                </div>
                <Switch checked={!!data.settings?.put_it_on_me_page_enabled} onCheckedChange={(v) => toggle("put_it_on_me_page_enabled", v)} />
              </div>
            </CardContent></Card>

            <Card><CardHeader><CardTitle className="text-base">Pending Nominations</CardTitle></CardHeader><CardContent>
              <NomList
                items={(noms?.nominations ?? []).filter((n: any) => n.status === "pending")}
                onApprove={async (id, amount) => {
                  try { await approveFn({ data: { nomination_id: id, amount } }); toast.success("Grant transferred"); inv(); }
                  catch (e: any) { toast.error(e.message); }
                }}
                onReject={async (id) => { await rejectFn({ data: { nomination_id: id } }); toast.success("Rejected"); inv(); }}
              />
            </CardContent></Card>

            <Card><CardHeader><CardTitle className="text-base">Grant History</CardTitle></CardHeader><CardContent>
              <List rows={data.grants.map((g: any) => ({
                label: `${g.campaigns?.title ?? "Campaign"} — ${new Date(g.approved_at).toLocaleDateString()}${g.stripe_transfer_id ? " ✓" : ""}`,
                value: money(g.amount),
              }))} />
            </CardContent></Card>
          </TabsContent>

          <TabsContent value="founding" className="mt-6 space-y-4">
            <Stat label="Founding Cosigners" value={`${data.foundingCount} / 100`} />
            <Card><CardContent className="pt-6">
              <div className="space-y-2">
                {data.profiles.slice(0, 100).map((p: any) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm">
                    <div className="flex-1">
                      <p className="font-medium">{p.name ?? "Unnamed"}</p>
                      <p className="text-xs text-muted-foreground">Rate: {(Number(p.founding_cosigner_rate) * 100).toFixed(0)}%</p>
                    </div>
                    <label className="flex items-center gap-1 text-xs">
                      <Switch checked={!!p.founding_cosigner}
                        onCheckedChange={async (v) => { await flagsFn({ data: { user_id: p.user_id, founding_cosigner: v } }); toast.success("Updated"); inv(); }} />
                      Founding
                    </label>
                    <label className="flex items-center gap-1 text-xs">
                      <Switch checked={!!p.is_nominator}
                        onCheckedChange={async (v) => { await flagsFn({ data: { user_id: p.user_id, is_nominator: v } }); toast.success("Updated"); inv(); }} />
                      Nominator
                    </label>
                  </div>
                ))}
              </div>
            </CardContent></Card>
          </TabsContent>

          <TabsContent value="moderation" className="mt-6 space-y-4">
            <div className="grid gap-3 sm:grid-cols-5">
              <Stat label="Checked (recent)" value={String(mod?.stats.total ?? 0)} />
              <Stat label="Auto-approved" value={String(mod?.stats.approved ?? 0)} />
              <Stat label="Flagged" value={String(mod?.stats.flagged ?? 0)} />
              <Stat label="Rejected" value={String(mod?.stats.rejected ?? 0)} />
              <Stat label="Admin overrides" value={String(mod?.stats.overridden ?? 0)} />
            </div>
            <Card><CardHeader><CardTitle className="text-base">Review Queue</CardTitle></CardHeader><CardContent>
              {(mod?.queue ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing waiting for review.</p>
              ) : (
                <div className="space-y-2">
                  {mod!.queue.map((m: any) => (
                    <div key={m.id} className="rounded border p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">
                            {m.content_type} · AI: {m.ai_decision} ({Math.round(Number(m.ai_confidence) * 100)}%)
                          </p>
                          <p className="text-xs text-muted-foreground">{new Date(m.created_at).toLocaleString()}</p>
                        </div>
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" onClick={async () => {
                            try { await modDecideFn({ data: { log_id: m.id, decision: "approved" } }); toast.success("Approved"); inv(); }
                            catch (e: any) { toast.error(e.message); }
                          }}>Approve</Button>
                          <Button size="sm" variant="destructive" onClick={async () => {
                            try { await modDecideFn({ data: { log_id: m.id, decision: "rejected" } }); toast.success("Removed"); inv(); }
                            catch (e: any) { toast.error(e.message); }
                          }}>Remove</Button>
                        </div>
                      </div>
                      {m.ai_reason && <p className="mt-1 text-xs text-amber-700">{m.ai_reason}</p>}
                      {m.content_text && (
                        <p className="mt-2 whitespace-pre-wrap rounded bg-muted p-2 text-xs">{m.content_text}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent></Card>

            <Card><CardHeader><CardTitle className="text-base">Moderation analytics (this month)</CardTitle></CardHeader><CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-4">
                <Stat label="Items moderated" value={String(modStats?.totalModerated ?? 0)} />
                <Stat label="Approval rate" value={`${modStats?.overallApprovalRate ?? 0}%`} />
                <Stat label="Avg AI confidence" value={`${modStats?.avgConfidence ?? 0}%`} />
                <Stat label="Escalated to human" value={String(modStats?.escalated ?? 0)} />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Stat label="Human overrides" value={`${modStats?.overrideCount ?? 0} (${modStats?.overrideRate ?? 0}%)`} />
                <Stat label="Appeals received" value={String(modStats?.appealsReceived ?? 0)} />
                <Stat label="Appeals overturned" value={`${modStats?.appealApprovalRate ?? 0}%`} />
              </div>

              {Object.keys(modStats?.byType ?? {}).length > 0 && (
                <div className="space-y-1">
                  <p className="text-sm font-medium">Approval rate by content type</p>
                  {Object.entries(modStats!.byType).map(([type, s]: [string, any]) => (
                    <div key={type} className="flex items-center justify-between rounded border px-3 py-1.5 text-sm">
                      <span className="capitalize">{type}</span>
                      <span className="text-muted-foreground">
                        {s.approvalRate}% of {s.total}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {(modStats?.recentOverrides ?? []).length > 0 && (
                <div className="space-y-1">
                  <p className="text-sm font-medium">Recent human overrides</p>
                  {modStats!.recentOverrides.map((o: any) => (
                    <div key={o.id} className="rounded border p-2 text-xs">
                      <p className="font-medium">
                        {o.content_type} · restored by {o.admin_name}
                        {o.decided_at ? ` · ${new Date(o.decided_at).toLocaleDateString()}` : ""}
                      </p>
                      {o.ai_reason && <p className="text-muted-foreground">AI said: {o.ai_reason}</p>}
                    </div>
                  ))}
                </div>
              )}
            </CardContent></Card>

            <Card><CardHeader><CardTitle className="text-base">Accounts flagged for review (24h)</CardTitle></CardHeader><CardContent>
              {(flagged?.accounts ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No account has hit 3 rejections in the last 24 hours.
                </p>
              ) : (
                <div className="space-y-2">
                  {flagged!.accounts.map((a: any) => (
                    <div key={a.user_id} className="rounded border p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-medium">{a.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {a.rejection_count} rejections
                            {a.account_created_at
                              ? ` · joined ${new Date(a.account_created_at).toLocaleDateString()}`
                              : ""}
                          </p>
                        </div>
                        <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-800">
                          Needs review
                        </span>

                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Review before acting — repeated rejections are surfaced, never auto-enforced.
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent></Card>
          </TabsContent>


          <TabsContent value="appeals" className="mt-6">
            <Card><CardContent className="pt-6">
              {(appealsData?.appeals ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No appeals submitted.</p>
              ) : (
                <div className="space-y-2">
                  {appealsData!.appeals.map((a: any) => (
                    <div key={a.id} className="rounded border p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">{a.content_type} — {a.content_description}</p>
                          <p className="text-xs text-muted-foreground">{new Date(a.created_at).toLocaleString()}</p>
                        </div>
                        {a.admin_decision ? (
                          <span className="rounded bg-muted px-2 py-0.5 text-xs capitalize">{a.admin_decision}</span>
                        ) : (
                          <div className="flex gap-2">
                            <Button size="sm" variant="outline" onClick={async () => {
                              await appealDecideFn({ data: { appeal_id: a.id, decision: "overturned" } }); toast.success("Overturned"); inv();
                            }}>Restore content</Button>
                            <Button size="sm" variant="ghost" onClick={async () => {
                              await appealDecideFn({ data: { appeal_id: a.id, decision: "upheld" } }); toast.success("Upheld"); inv();
                            }}>Uphold removal</Button>
                          </div>
                        )}
                      </div>
                      <p className="mt-2 whitespace-pre-wrap rounded bg-muted p-2 text-xs">{a.appeal_reason}</p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent></Card>
          </TabsContent>

          <TabsContent value="viral" className="mt-6">
            <ViralAdminPanel />
          </TabsContent>

          <TabsContent value="errors" className="mt-6">


            <Card><CardContent className="pt-6">
              {(data.payoutErrors ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No payout errors.</p>
              ) : (
                <div className="space-y-2">
                  {data.payoutErrors.map((e: any) => (
                    <div key={e.id} className="rounded border p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-medium">{e.kind} — ${Number(e.amount).toFixed(2)}</p>
                          <p className="text-xs text-muted-foreground">{new Date(e.created_at).toLocaleString()} · user {e.user_id?.slice(0, 8) ?? "—"}</p>
                        </div>
                        {e.resolved ? (
                          <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">Resolved</span>
                        ) : (
                          <Button size="sm" onClick={async () => {
                            try { const r = await retryFn({ data: { id: e.id } }); toast.success(r.message); inv(); }
                            catch (err: any) { toast.error(err.message); }
                          }}>Retry</Button>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-destructive">{e.stripe_error_code ? `[${e.stripe_error_code}] ` : ""}{e.error_message}</p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent></Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

/** Dollar amounts always show cents, so a total reads exactly as it is stored. */
function money(value: unknown) {
  return `$${Number(value ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function Stat({ label, value }: { label: string; value: string }) {
  return <Card><CardContent className="pt-6"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-bold">{value}</p></CardContent></Card>;
}
function List({ rows }: { rows: { label: string; value: string }[] }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No data yet.</p>;
  return <ul className="divide-y">{rows.map((r, i) => <li key={i} className="flex justify-between py-2 text-sm"><span>{r.label}</span><span className="font-medium">{r.value}</span></li>)}</ul>;
}
function MonthChart({ rows }: { rows: { month: string; tier1: number; tier2: number }[] }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No events yet.</p>;
  const max = Math.max(...rows.map((r) => r.tier1 + r.tier2), 1);
  return (
    <div className="flex items-end gap-3">
      {rows.map((r) => (
        <div key={r.month} className="flex flex-col items-center gap-1">
          <div className="flex h-32 flex-col justify-end">
            <div style={{ height: `${(r.tier2 / max) * 100}%` }} className="w-8 bg-secondary" />
            <div style={{ height: `${(r.tier1 / max) * 100}%` }} className="w-8 bg-primary" />
          </div>
          <span className="text-[10px] text-muted-foreground">{r.month}</span>
        </div>
      ))}
    </div>
  );
}
function NomList({ items, onApprove, onReject }: {
  items: any[]; onApprove: (id: string, amount: number) => void; onReject: (id: string) => void;
}) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">No pending nominations.</p>;
  return <div className="space-y-3">{items.map((n) => <NomRow key={n.id} n={n} onApprove={onApprove} onReject={onReject} />)}</div>;
}
function NomRow({ n, onApprove, onReject }: { n: any; onApprove: (id: string, amount: number) => void; onReject: (id: string) => void }) {
  const [amount, setAmount] = useState("100");
  return (
    <div className="rounded border p-3 text-sm">
      <p className="font-medium">{n.campaigns?.title ?? n.campaign_id}</p>
      <p className="text-xs text-muted-foreground">by {n.profiles?.name ?? "Unknown"}</p>
      <p className="mt-2 italic">"{n.statement}"</p>
      <div className="mt-3 flex gap-2">
        <Input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-32" />
        <Button size="sm" onClick={() => onApprove(n.id, Number(amount))}>Approve grant</Button>
        <Button size="sm" variant="ghost" onClick={() => onReject(n.id)}>Reject</Button>
      </div>
    </div>
  );
}
