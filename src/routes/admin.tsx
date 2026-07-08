import { createFileRoute, notFound } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { isAdmin, adminOverview, adminProcessPayouts } from "@/lib/admin.functions";
import {
  adminListNominations,
  adminApproveGrant,
  adminRejectNomination,
  adminUpdateSettings,
  adminSetProfileFlags,
} from "@/lib/putitonme.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/use-auth";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Admin — Cosign" }] }),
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
  const payoutsFn = useServerFn(adminProcessPayouts);
  const qc = useQueryClient();

  const { data } = useQuery({ queryKey: ["admin-overview"], queryFn: () => overviewFn() });
  const { data: noms } = useQuery({ queryKey: ["admin-noms"], queryFn: () => nomsFn() });

  if (!data) return <div className="p-8"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  const inv = () => { qc.invalidateQueries({ queryKey: ["admin-overview"] }); qc.invalidateQueries({ queryKey: ["admin-noms"] }); };

  const toggle = async (key: "nominations_enabled" | "put_it_on_me_page_enabled", value: boolean) => {
    await settingsFn({ data: { [key]: value } });
    toast.success("Updated"); inv();
  };

  const runPayouts = async () => {
    try {
      const r = await payoutsFn();
      toast.success(`Processed ${r.processed} payout(s)`); inv();
    } catch (e: any) { toast.error(e.message); }
  };

  return (
    <div className="min-h-screen px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <h1 className="text-3xl font-bold text-foreground">Admin</h1>

        <Tabs defaultValue="analytics" className="mt-6">
          <TabsList>
            <TabsTrigger value="analytics">Referral Analytics</TabsTrigger>
            <TabsTrigger value="fund">Put It On Me</TabsTrigger>
            <TabsTrigger value="founding">Founding Cosigners</TabsTrigger>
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
              <p className="mt-2 text-xs text-muted-foreground">Marks earnings ≥ $10 as paid_out and emails referrers. Actual bank transfer is manual.</p>
            </CardContent></Card>
          </TabsContent>

          <TabsContent value="fund" className="mt-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <Stat label="Fund Balance" value={`$${Number(data.settings?.fund_balance ?? 0).toLocaleString()}`} />
              <Stat label="Total Contributed" value={`$${Number(data.settings?.fund_total_contributed ?? 0).toLocaleString()}`} />
              <Stat label="Total Granted" value={`$${Number(data.settings?.fund_total_granted ?? 0).toLocaleString()}`} />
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
                  try { await approveFn({ data: { nomination_id: id, amount } }); toast.success("Grant awarded"); inv(); }
                  catch (e: any) { toast.error(e.message); }
                }}
                onReject={async (id) => {
                  await rejectFn({ data: { nomination_id: id } }); toast.success("Rejected"); inv();
                }}
              />
            </CardContent></Card>

            <Card><CardHeader><CardTitle className="text-base">Grant History</CardTitle></CardHeader><CardContent>
              <List rows={data.grants.map((g: any) => ({
                label: `${g.campaigns?.title ?? "Campaign"} — ${new Date(g.approved_at).toLocaleDateString()}`,
                value: `$${Number(g.amount).toLocaleString()}`,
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
                      <Switch
                        checked={!!p.founding_cosigner}
                        onCheckedChange={async (v) => {
                          await flagsFn({ data: { user_id: p.user_id, founding_cosigner: v } });
                          toast.success("Updated"); inv();
                        }}
                      />
                      Founding
                    </label>
                    <label className="flex items-center gap-1 text-xs">
                      <Switch
                        checked={!!p.is_nominator}
                        onCheckedChange={async (v) => {
                          await flagsFn({ data: { user_id: p.user_id, is_nominator: v } });
                          toast.success("Updated"); inv();
                        }}
                      />
                      Nominator
                    </label>
                  </div>
                ))}
              </div>
            </CardContent></Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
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
  items: any[];
  onApprove: (id: string, amount: number) => void;
  onReject: (id: string) => void;
}) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">No pending nominations.</p>;
  return (
    <div className="space-y-3">
      {items.map((n) => <NomRow key={n.id} n={n} onApprove={onApprove} onReject={onReject} />)}
    </div>
  );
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
