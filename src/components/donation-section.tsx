import { Progress } from "@/components/ui/progress";
import { fundingProgress } from "@/lib/funding-progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Verified, Heart, Users, Calendar, Target, Pencil } from "lucide-react";
import { useMemo, useState } from "react";
import { calculatePaymentAmounts, tipPercentSchema, donationAmountSchema, DONATION_AMOUNT_ERROR, MIN_DONATION_AMOUNT, MAX_DONATION_AMOUNT } from "@/lib/donation-validation";

interface DonationSectionProps {
  campaign: {
    id: string;
    title: string;
    goal_amount: number;
    amount_raised: number;
    donor_count: number;
    is_poc_verified: boolean;
    donation_labels?: unknown;
    creator?: {
      name?: string | null;
      avatar_url?: string | null;
      bio?: string | null;
      is_poc_verified?: boolean;
    } | null;
  };

  onCheckout: (data: {
    amount: number;
    tip_percent: number;
    donor_name: string;
    donor_email: string;
    message?: string;
    is_anonymous: boolean;
    show_amount: boolean;
  }) => Promise<void>;
}

const DEFAULT_TIP_PERCENT = 5;

/** Seven preset donation amounts, smallest to largest (mirrors moderation.server). */
const PRESET_AMOUNTS = [10, 25, 50, 100, 250, 500, 1000];


export function DonationSection({ campaign, onCheckout }: DonationSectionProps) {
  const [amount, setAmount] = useState<string>("50");
  const [donorName, setDonorName] = useState("");
  const [donorEmail, setDonorEmail] = useState("");
  const [message, setMessage] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [showAmount, setShowAmount] = useState(true);
  const [loading, setLoading] = useState(false);

  // Tip state
  const [tipEnabled, setTipEnabled] = useState(true);
  const [tipPercent, setTipPercent] = useState<number>(DEFAULT_TIP_PERCENT);
  const [editingTip, setEditingTip] = useState(false);

  // AI-generated donation button labels, one per preset amount (Section 1).
  // When absent or malformed we simply show dollar amounts with no labels.
  const labels = useMemo(() => {
    const raw = campaign.donation_labels;
    if (!Array.isArray(raw)) return [] as string[];
    const clean = raw.filter((l): l is string => typeof l === "string" && l.trim().length > 0);
    return clean.length === PRESET_AMOUNTS.length ? clean : ([] as string[]);
  }, [campaign.donation_labels]);
  const ctaLabel = "Cosign This";


  const donationAmount = Math.max(0, Number(amount) || 0);
  const validAmount = donationAmountSchema.safeParse(donationAmount).success;

  const selectedTipPercent = tipEnabled ? tipPercent : 0;
  const validTip = tipPercentSchema.safeParse(selectedTipPercent).success;
  const preview = validAmount && validTip
    ? calculatePaymentAmounts(donationAmount, selectedTipPercent)
    : null;
  const tipAmount = preview?.tipAmount ?? 0;
  const total = preview ? preview.totalCents / 100 : donationAmount;

  const progress = fundingProgress(Number(campaign.amount_raised), Number(campaign.goal_amount));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validAmount || !validTip) return;
    setLoading(true);
    try {
      await onCheckout({
        amount: donationAmount,
        tip_percent: selectedTipPercent,
        donor_name: donorName,
        donor_email: donorEmail,
        message: message || undefined,
        is_anonymous: isAnonymous,
        show_amount: showAmount,
      });
    } finally {
      setLoading(false);
    }
  };

  const presetAmounts = PRESET_AMOUNTS;
  const selectedLabel = labels[presetAmounts.indexOf(donationAmount)] ?? null;


  return (
    <div className="space-y-6">
      <div className="rounded-2xl border bg-card p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
            {campaign.creator?.avatar_url ? (
              <img src={campaign.creator.avatar_url} alt="" className="h-12 w-12 rounded-full object-cover" />
            ) : (
              <span className="text-lg font-bold text-primary">{(campaign.creator?.name ?? "?")[0]}</span>
            )}
          </div>
          <div>
            <p className="font-semibold text-card-foreground">{campaign.creator?.name ?? "Anonymous"}</p>
            {campaign.creator?.is_poc_verified && (
              <Badge variant="outline" className="mt-0.5 gap-1 border-gold/50 text-gold">
                <Verified className="h-3 w-3" />
                POC-Verified Creator
              </Badge>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border bg-card p-6">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <p className="text-3xl font-bold text-primary">${Number(campaign.amount_raised).toLocaleString("en-US")}</p>
            <p className="text-sm text-muted-foreground">of ${Number(campaign.goal_amount).toLocaleString("en-US")} goal</p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold text-foreground">{progress.label}%</p>
            <p className="text-sm text-muted-foreground">funded</p>
          </div>
        </div>
        <Progress value={progress.value} className="h-2" />
        <div className="mt-4 flex items-center gap-4 text-sm text-muted-foreground">
          <div className="flex items-center gap-1">
            <Users className="h-4 w-4" />
            {campaign.donor_count} donor{campaign.donor_count !== 1 ? "s" : ""}
          </div>
          <div className="flex items-center gap-1">
            <Calendar className="h-4 w-4" />
            Active
          </div>
          <div className="flex items-center gap-1">
            <Target className="h-4 w-4" />
            ${Number(campaign.goal_amount - campaign.amount_raised).toLocaleString("en-US")} to go
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="rounded-2xl border bg-card p-6">
        <h3 className="text-lg font-semibold text-card-foreground">{ctaLabel}</h3>
        <p className="mt-1 text-sm text-muted-foreground">Every donation is a public endorsement.</p>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {presetAmounts.map((preset, i) => (
            <button
              key={preset}
              type="button"
              onClick={() => setAmount(String(preset))}
              className={`rounded-lg border px-3 py-2.5 text-center transition-colors ${
                amount === String(preset)
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background hover:bg-secondary"
              }`}
            >
              <span className="block text-sm font-semibold">${preset.toLocaleString("en-US")}</span>
              {labels[i] && (
                <span
                  className={`mt-0.5 block text-[11px] leading-tight ${
                    amount === String(preset) ? "text-primary-foreground/80" : "text-muted-foreground"
                  }`}
                >
                  {labels[i]}
                </span>
              )}
            </button>
          ))}

        </div>
        <div className="mt-3">
          <Label htmlFor="custom-amount">Custom amount</Label>
          <div className="relative mt-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">$</span>
            <Input
              id="custom-amount"
              type="number"
              min={MIN_DONATION_AMOUNT}
              max={MAX_DONATION_AMOUNT}
              step="0.01"
              aria-invalid={!validAmount}
              aria-describedby={!validAmount ? "donation-amount-error" : undefined}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="pl-7"
              required
            />
          </div>
          {!validAmount && <p id="donation-amount-error" role="alert" className="mt-2 text-sm text-destructive">{DONATION_AMOUNT_ERROR}</p>}
        </div>

        {/* Platform tip */}
        <div className="mt-4 rounded-xl border border-dashed bg-secondary/40 p-4">
          <div className="flex items-start gap-3">
            <Checkbox
              id="tip"
              checked={tipEnabled}
              onCheckedChange={(v) => setTipEnabled(v as boolean)}
              className="mt-0.5"
            />
            <div className="flex-1">
              <Label htmlFor="tip" className="text-sm font-medium">
                Support the platform that makes this possible
              </Label>
              <p className="mt-1 text-xs text-muted-foreground">
                Cosign doesn't take a cut of donations. Optional tips keep us running.
              </p>

              {tipEnabled && (
                <div className="mt-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm">
                    {editingTip ? (
                      <div className="relative">
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          value={tipPercent}
                          onChange={(e) => setTipPercent(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                          onBlur={() => setEditingTip(false)}
                          autoFocus
                          className="h-8 w-20 pr-6"
                        />
                        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                          %
                        </span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditingTip(true)}
                        className="inline-flex items-center gap-1 rounded-md bg-background px-2 py-1 text-sm font-semibold text-primary hover:bg-background/70"
                      >
                        {tipPercent}% <Pencil className="h-3 w-3 text-muted-foreground" />
                      </button>
                    )}
                    <span className="text-muted-foreground">tip</span>
                  </div>
                  <span className="text-sm font-semibold text-foreground">
                    ${tipAmount.toFixed(2)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <Label htmlFor="donor-name">Your name</Label>
            <Input id="donor-name" value={donorName} onChange={(e) => setDonorName(e.target.value)} required />
          </div>
          <div>
            <Label htmlFor="donor-email">Email</Label>
            <Input id="donor-email" type="email" value={donorEmail} onChange={(e) => setDonorEmail(e.target.value)} required />
          </div>
          <div>
            <Label htmlFor="message">Message (optional)</Label>
            <Textarea id="message" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} />
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="anonymous" checked={isAnonymous} onCheckedChange={(v) => setIsAnonymous(v as boolean)} />
            <Label htmlFor="anonymous" className="text-sm font-normal">Make this donation anonymous</Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="show-amount" checked={showAmount} onCheckedChange={(v) => setShowAmount(v as boolean)} />
            <Label htmlFor="show-amount" className="text-sm font-normal">Show my donation amount on the donor wall</Label>
          </div>
        </div>

        {/* Breakdown */}
        <div className="mt-5 space-y-1 rounded-lg bg-secondary/40 p-3 text-sm">
          <div className="flex justify-between text-muted-foreground">
            <span>Campaign donation</span>
            <span>${donationAmount.toFixed(2)}</span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>Platform tip</span>
            <span>${tipAmount.toFixed(2)}</span>
          </div>
          <div className="mt-1 flex justify-between border-t border-border pt-2 font-semibold text-foreground">
            <span>Total today</span>
            <span>${total.toFixed(2)}</span>
          </div>
        </div>

        <Button type="submit" className="mt-4 w-full gap-2" disabled={loading || !validAmount || !validTip}>
          <Heart className="h-4 w-4" />
          {loading
            ? "Redirecting to checkout..."
            : `${selectedLabel ?? ctaLabel} — $${total.toFixed(2)}`}

        </Button>
        <p className="mt-2 text-center text-xs text-muted-foreground">
          Secure checkout. You'll be redirected to complete payment.
        </p>
      </form>
    </div>
  );
}
