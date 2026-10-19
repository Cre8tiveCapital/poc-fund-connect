import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { createPlatformCheckout } from "@/lib/checkout.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Heart, CheckCircle2 } from "lucide-react";
import { donationAmountSchema, DONATION_AMOUNT_ERROR, MIN_DONATION_AMOUNT, MAX_DONATION_AMOUNT } from "@/lib/donation-validation";

const searchSchema = z.object({ thanks: z.string().optional() });

export const Route = createFileRoute("/support-cosign")({
  validateSearch: (s) => searchSchema.parse(s),
  head: () => ({
    meta: [
      { title: "Support Cosign — Keep the platform free" },
      { name: "description", content: "Cosign doesn't take a cut of donations. Your tip keeps the platform free for creators and donors." },
      { property: "og:title", content: "Support Cosign" },
      { property: "og:description", content: "Keep the platform free for creators and donors." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://thecosign.app/support-cosign" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Support Cosign" },
      { name: "twitter:description", content: "Keep the platform free for creators and donors." },
    ],
    links: [{ rel: "canonical", href: "https://thecosign.app/support-cosign" }],
  }),
  component: SupportCosignPage,
});

const PRESETS = [5, 10, 25, 50];

function SupportCosignPage() {
  const search = useSearch({ from: "/support-cosign" });
  const checkout = useServerFn(createPlatformCheckout);
  const [amount, setAmount] = useState("10");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const validAmount = donationAmountSchema.safeParse(Number(amount)).success;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!validAmount) return;
    setLoading(true);
    try {
      const { url } = await checkout({ data: { return_origin: window.location.origin, amount: amt, donor_name: name, donor_email: email } });
      const inIframe = window.top && window.top !== window.self;
      if (inIframe) {
        try { if (window.top) window.top.location.href = url; }
        catch { window.open(url, "_blank", "noopener,noreferrer"); }
      } else {
        window.location.href = url;
      }
    } catch (err) {
      toast.error((err as Error).message || "Could not start checkout");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      {search.thanks && (
        <div className="mb-6 flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm">
          <CheckCircle2 className="h-5 w-5 text-primary" />
          <span>Thank you for supporting Cosign. Your tip keeps the platform free for creators.</span>
        </div>
      )}
      <h1 className="text-3xl font-bold text-foreground sm:text-4xl">Love what Cosign is doing?</h1>
      <p className="mt-3 text-muted-foreground">
        Cosign doesn't take a cut of campaign donations. We rely on optional tips to keep the platform free
        for creators and donors. Any amount helps.
      </p>

      <form onSubmit={submit} className="mt-8 rounded-2xl border bg-card p-6">
        <Label className="text-sm font-medium">Choose an amount</Label>
        <div className="mt-2 grid grid-cols-4 gap-2">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setAmount(String(p))}
              className={`rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${
                amount === String(p)
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background hover:bg-secondary"
              }`}
            >
              ${p}
            </button>
          ))}
        </div>
        <div className="mt-3">
          <Label htmlFor="amt">Custom amount</Label>
          <div className="relative mt-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
            <Input id="amt" type="number" min={MIN_DONATION_AMOUNT} max={MAX_DONATION_AMOUNT} step="0.01" aria-invalid={!validAmount} aria-describedby={!validAmount ? "support-amount-error" : undefined} value={amount} onChange={(e) => setAmount(e.target.value)} className="pl-7" required />
          </div>
          {!validAmount && <p id="support-amount-error" role="alert" className="mt-2 text-sm text-destructive">{DONATION_AMOUNT_ERROR}</p>}
        </div>
        <div className="mt-4 space-y-3">
          <div>
            <Label htmlFor="n">Your name</Label>
            <Input id="n" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div>
            <Label htmlFor="e">Email</Label>
            <Input id="e" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
        </div>
        <Button type="submit" className="mt-5 w-full gap-2" disabled={loading || !validAmount}>
          <Heart className="h-4 w-4" />
          {loading ? "Redirecting..." : `Support Cosign — $${Number(amount || 0).toFixed(2)}`}
        </Button>
        <p className="mt-2 text-center text-xs text-muted-foreground">
          Secure checkout via Stripe. One-time tip, no subscription.
        </p>
      </form>
    </div>
  );
}
