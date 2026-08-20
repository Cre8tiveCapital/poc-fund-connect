import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Copy, Share2, Check, DollarSign, Users, TrendingUp, ShieldCheck } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getMyRipple } from "@/lib/referrals.functions";
import { getMyStripeConnect, startStripeOnboarding } from "@/lib/stripe-connect.functions";
import { useState } from "react";
import { toast } from "sonner";
import { FoundingBadge } from "@/components/founding-badge";

export function RippleDashboard() {
  const fetchRipple = useServerFn(getMyRipple);
  const fetchConnect = useServerFn(getMyStripeConnect);
  const startOnboarding = useServerFn(startStripeOnboarding);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["my-ripple"], queryFn: () => fetchRipple() });
  const { data: connect } = useQuery({ queryKey: ["my-stripe-connect"], queryFn: () => fetchConnect() });
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);

  if (isLoading || !data) {
    return <Card><CardContent className="pt-6 text-sm text-muted-foreground">Loading Ripple Earnings…</CardContent></Card>;
  }

  const link = data.code ? `${typeof window !== "undefined" ? window.location.origin : "https://thecosign.app"}/ref/${data.code}` : "";
  const nextThreshold = 10;
  const progress = Math.min(100, (data.pendingEarnings / nextThreshold) * 100);

  const copy = async () => {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    toast.success("Referral link copied");
    setTimeout(() => setCopied(false), 1500);
  };

  const share = async () => {
    if (!link) return;
    if (navigator.share) {
      try { await navigator.share({ url: link, title: "Cosign", text: "Join me on Cosign" }); } catch { /* cancelled */ }
    } else { copy(); }
  };

  const connectStripe = async () => {
    setStarting(true);
    try {
      const { url } = await startOnboarding();
      window.location.href = url;
    } catch (e: any) {
      toast.error(e.message ?? "Could not start Stripe onboarding");
      setStarting(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle>Your Referral Link</CardTitle>
          {data.profile?.founding_cosigner && <FoundingBadge />}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2">
            <Input readOnly value={link} />
            <Button variant="outline" onClick={copy} className="gap-1">
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied" : "Copy"}
            </Button>
            <Button variant="outline" onClick={share} className="gap-1">
              <Share2 className="h-4 w-4" /> Share
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Earn {(Number(data.profile?.founding_cosigner_rate ?? 0.1) * 100).toFixed(0)}% of the platform tip on every donation from your link, plus {((Number(data.profile?.founding_cosigner_rate ?? 0.1) / 2) * 100).toFixed(0)}% on second-tier referrals.
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={<DollarSign className="h-5 w-5 text-primary" />} label="Lifetime Earnings" value={`$${data.totalEarnings.toFixed(2)}`} />
        <StatCard icon={<Users className="h-5 w-5 text-primary" />} label="People Referred" value={String(data.directReferrals)} />
        <StatCard icon={<TrendingUp className="h-5 w-5 text-primary" />} label="Volume Driven" value={`$${data.volumeDriven.toFixed(0)}`} />
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Payout Method</CardTitle></CardHeader>
        <CardContent>
          {connect?.connected && connect?.payoutsEnabled ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <ShieldCheck className="h-4 w-4" /> Stripe connected — payouts enabled
            </div>
          ) : connect?.connected ? (
            <div className="space-y-2">
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Stripe onboarding started but not complete. Finish setup to receive payouts.
              </div>
              <Button onClick={connectStripe} disabled={starting}>{starting ? "Opening…" : "Finish Stripe setup"}</Button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Connect a Stripe account to receive your monthly referral earnings. Payouts run on the 1st of each month for balances over $10.
              </p>
              <Button onClick={connectStripe} disabled={starting} className="gap-1">
                {starting ? "Opening…" : "Connect Stripe to Receive Earnings"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Next Payout</CardTitle></CardHeader>
        <CardContent>
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">${data.pendingEarnings.toFixed(2)} pending</span>
            <span className="text-muted-foreground">Threshold ${nextThreshold}</span>
          </div>
          <Progress value={progress} className="mt-2 h-3" />
          <p className="mt-2 text-xs text-muted-foreground">
            Payouts run monthly. Earnings under $10 roll over.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Recent Ripple Events</CardTitle></CardHeader>
        <CardContent>
          {data.earnings.length === 0 ? (
            <p className="text-sm text-muted-foreground">No referral earnings yet. Share your link to start the ripple.</p>
          ) : (
            <ul className="divide-y">
              {data.earnings.slice(0, 10).map((e: any) => (
                <li key={e.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="text-muted-foreground">
                    Tier {e.tier} · {new Date(e.created_at).toLocaleDateString()}
                  </span>
                  <span className="font-semibold text-primary">+${Number(e.earning_amount).toFixed(2)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-center gap-2">{icon}<span className="text-sm text-muted-foreground">{label}</span></div>
        <p className="mt-2 text-2xl font-bold text-foreground">{value}</p>
      </CardContent>
    </Card>
  );
}
