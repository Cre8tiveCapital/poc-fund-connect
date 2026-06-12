import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Verified, Heart, Users, Calendar, Target } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useAuthActions } from "@/hooks/use-auth-actions";

interface DonationSectionProps {
  campaign: {
    id: string;
    title: string;
    goal_amount: number;
    amount_raised: number;
    donor_count: number;
    is_poc_verified: boolean;
    creator?: {
      name?: string | null;
      avatar_url?: string | null;
      bio?: string | null;
      is_poc_verified?: boolean;
    } | null;
  };
  onDonate: (data: { amount: number; donor_name: string; donor_email: string; message?: string; is_anonymous: boolean }) => Promise<void>;
}

export function DonationSection({ campaign, onDonate }: DonationSectionProps) {
  const { user } = useAuth();
  const { signOut } = useAuthActions();
  const [amount, setAmount] = useState<string>("50");
  const [donorName, setDonorName] = useState("");
  const [donorEmail, setDonorEmail] = useState("");
  const [message, setMessage] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [loading, setLoading] = useState(false);

  const percent = Math.min(
    Math.round((Number(campaign.amount_raised) / Number(campaign.goal_amount)) * 100),
    100
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onDonate({
        amount: Number(amount),
        donor_name: donorName,
        donor_email: donorEmail,
        message: message || undefined,
        is_anonymous: isAnonymous,
      });
      setAmount("50");
      setDonorName("");
      setDonorEmail("");
      setMessage("");
      setIsAnonymous(false);
    } finally {
      setLoading(false);
    }
  };

  const presetAmounts = [25, 50, 100, 250, 500];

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
            <p className="text-3xl font-bold text-primary">${Number(campaign.amount_raised).toLocaleString()}</p>
            <p className="text-sm text-muted-foreground">of ${Number(campaign.goal_amount).toLocaleString()} goal</p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold text-foreground">{percent}%</p>
            <p className="text-sm text-muted-foreground">funded</p>
          </div>
        </div>
        <Progress value={percent} className="h-2" />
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
            ${Number(campaign.goal_amount - campaign.amount_raised).toLocaleString()} to go
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="rounded-2xl border bg-card p-6">
        <h3 className="text-lg font-semibold text-card-foreground">Make a Donation</h3>
        <p className="mt-1 text-sm text-muted-foreground">Support this campaign directly.</p>

        <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {presetAmounts.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setAmount(String(preset))}
              className={`rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${
                amount === String(preset)
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background hover:bg-secondary"
              }`}
            >
              ${preset}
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
              min="1"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="pl-7"
              required
            />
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
        </div>

        <Button type="submit" className="mt-5 w-full gap-2" disabled={loading}>
          <Heart className="h-4 w-4" />
          {loading ? "Processing..." : `Donate $${amount}`}
        </Button>
      </form>
    </div>
  );
}
