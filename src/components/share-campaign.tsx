import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Copy, Check, Twitter, Facebook } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { useServerFn } from "@tanstack/react-start";
import { getMyRipple } from "@/lib/referrals.functions";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

export function ShareCampaign({ campaignId, campaignTitle }: { campaignId: string; campaignTitle: string }) {
  const { isAuthenticated } = useAuth();
  const fetchRipple = useServerFn(getMyRipple);
  const { data } = useQuery({
    queryKey: ["my-ripple-share"],
    queryFn: () => fetchRipple(),
    enabled: isAuthenticated,
  });
  const code = data?.code ?? null;
  const origin = typeof window !== "undefined" ? window.location.origin : "https://cosign.me";
  const url = `${origin}/campaigns/${campaignId}${code ? `?ref=${code}` : ""}`;
  const shareText = `Cosign this campaign: ${campaignTitle}`;
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("Link copied");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy");
    }
  };

  return (
    <div className="mt-10 rounded-2xl border bg-card p-5">
      <h3 className="text-base font-semibold text-card-foreground">Share this campaign</h3>
      {isAuthenticated ? (
        <p className="mt-1 text-xs text-muted-foreground">
          Your referral code is attached — you'll earn a share of platform tips when donations come from your link.
        </p>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">
          <Link to="/auth" className="text-primary hover:underline">Sign up</Link> to earn from sharing this campaign.
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <Input readOnly value={url} className="text-xs" />
        <Button variant="outline" size="sm" onClick={copy} className="gap-1">
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <div className="mt-3 flex gap-2">
        <a
          href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(url)}`}
          target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-md border border-input bg-background px-3 py-2 text-xs hover:bg-accent"
        >
          <Twitter className="h-3 w-3" /> X
        </a>
        <a
          href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}&quote=${encodeURIComponent(shareText)}`}
          target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-md border border-input bg-background px-3 py-2 text-xs hover:bg-accent"
        >
          <Facebook className="h-3 w-3" /> Facebook
        </a>
      </div>
    </div>
  );
}
