import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { isAdmin, adminRunPayouts } from "@/lib/admin.functions";
import {
  testTriggerDonation,
  testAddReferralEarning,
  testFileBadgeReport,
  testListMyCampaigns,
} from "@/lib/test-suite.functions";
import { adminApproveGrant, adminListNominations } from "@/lib/putitonme.functions";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, FlaskConical } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin_/test-suite")({
  head: () => ({ meta: [
    { title: "Admin · Test Suite — Cosign" },
    { name: "description", content: "Cosign admin tools for checking donations, referral payouts, grants and badge reports." },
    { property: "og:title", content: "Admin · Test Suite — Cosign" },
    { property: "og:description", content: "Cosign admin tools for checking donations, referral payouts, grants and badge reports." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex, nofollow" },
  ] }),
  component: TestSuitePage,
  notFoundComponent: () => (
    <div className="flex min-h-screen items-center justify-center"><p className="text-muted-foreground">Not found</p></div>
  ),
});

function TestSuitePage() {
  const { isAuthenticated, loading } = useAuth();
  const check = useServerFn(isAdmin);
  const { data: adm, isLoading } = useQuery({ queryKey: ["is-admin"], queryFn: () => check(), enabled: isAuthenticated });

  if (loading || (isAuthenticated && isLoading)) {
    return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }
  if (!isAuthenticated || !adm?.isAdmin) throw notFound();
  return <Inner />;
}

function Inner() {
  const donateFn = useServerFn(testTriggerDonation);
  const earnFn = useServerFn(testAddReferralEarning);
  const reportFn = useServerFn(testFileBadgeReport);
  const listFn = useServerFn(testListMyCampaigns);
  const payoutsFn = useServerFn(adminRunPayouts);
  const nomsFn = useServerFn(adminListNominations);
  const approveFn = useServerFn(adminApproveGrant);

  const { data: campaigns } = useQuery({ queryKey: ["test-campaigns"], queryFn: () => listFn() });
  const { data: noms } = useQuery({ queryKey: ["test-noms"], queryFn: () => nomsFn() });

  const [campaignId, setCampaignId] = useState<string>("");
  const [refCode, setRefCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const chosenCampaign = campaignId || campaigns?.campaigns?.[0]?.id || "";
  const pendingNom = noms?.nominations?.find((n: any) => n.status === "pending");

  const run = async (label: string, fn: () => Promise<any>) => {
    setBusy(label);
    try {
      const r = await fn();
      toast.success(`${label} ok: ${JSON.stringify(r)}`);
    } catch (e: any) { toast.error(`${label} failed: ${e.message}`); }
    finally { setBusy(null); }
  };

  return (
    <div className="min-h-screen px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-6 w-6 text-primary" />
          <h1 className="text-3xl font-bold">Test Suite</h1>
        </div>
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
          TEST MODE ONLY — DO NOT USE IN PRODUCTION.
        </div>

        <Card>
          <CardHeader><CardTitle className="text-base">Target campaign</CardTitle></CardHeader>
          <CardContent>
            <select
              className="w-full rounded border p-2 text-sm"
              value={chosenCampaign}
              onChange={(e) => setCampaignId(e.target.value)}
            >
              {(campaigns?.campaigns ?? []).map((c: any) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">1. Test donation ($50 + $2.50 tip)</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Input placeholder="Optional referral code" value={refCode} onChange={(e) => setRefCode(e.target.value)} />
            <Button
              disabled={!chosenCampaign || busy === "donation"}
              onClick={() => run("donation", () => donateFn({ data: { campaign_id: chosenCampaign, amount: 50, tip: 2.5, referral_code: refCode || undefined } }))}
            >{busy === "donation" ? "…" : "Trigger test donation"}</Button>
            <p className="text-xs text-muted-foreground">Creates donation row, credits campaign, increments fund by $0.25, logs fund_contribution, records referral earning if code matches.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">2. Test referral earning ($0.25 to me)</CardTitle></CardHeader>
          <CardContent>
            <Button disabled={busy === "earn"} onClick={() => run("earn", () => earnFn({ data: { amount: 0.25 } }))}>
              {busy === "earn" ? "…" : "Add $0.25 to my ripple"}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">3. Run monthly payouts now</CardTitle></CardHeader>
          <CardContent>
            <Button disabled={busy === "payouts"} onClick={() => run("payouts", () => payoutsFn())}>
              {busy === "payouts" ? "…" : "Process payouts"}
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">Runs the same payout as the monthly schedule: Stripe transfers for anyone with ≥ $10 unpaid and a connected Stripe account. Test earnings are only paid with a Stripe test key.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">4. Approve a pending grant ($5)</CardTitle></CardHeader>
          <CardContent>
            {pendingNom ? (
              <Button
                disabled={busy === "grant"}
                onClick={() => run("grant", () => approveFn({ data: { nomination_id: pendingNom.id, amount: 5 } }))}
              >
                {busy === "grant" ? "…" : `Approve $5 grant for "${pendingNom.campaigns?.title ?? pendingNom.campaign_id}"`}
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">No pending nomination available.</p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">Requires creator to have connected Stripe.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">5. File 3 test badge reports</CardTitle></CardHeader>
          <CardContent>
            <Button
              disabled={!chosenCampaign || busy === "reports"}
              onClick={() => run("reports", () => reportFn({ data: { campaign_id: chosenCampaign, count: 3 } }))}
            >{busy === "reports" ? "…" : "File 3 reports"}</Button>
            <p className="mt-2 text-xs text-muted-foreground">Fires safety@thecosign.app alert when total ≥ 3.</p>
          </CardContent>
        </Card>

        <Link to="/admin" className="inline-block text-sm text-primary hover:underline">← Back to admin</Link>
      </div>
    </div>
  );
}
