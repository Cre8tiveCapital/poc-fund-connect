import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Copy, Check, Twitter, Facebook, Share2, QrCode, Download, Code2, Link2, MessageCircle, Mail } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { useServerFn } from "@tanstack/react-start";
import { getCampaignShareLink } from "@/lib/growth.functions";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

export function ShareCampaign({
  campaignId,
  campaignTitle,
  teamMemberId,
}: {
  campaignId: string;
  campaignTitle: string;
  teamMemberId?: string;
}) {
  const { isAuthenticated } = useAuth();
  const fetchLink = useServerFn(getCampaignShareLink);
  const { data } = useQuery({
    queryKey: ["campaign-share-link", campaignId],
    queryFn: () => fetchLink({ data: { campaign_id: campaignId } }),
    enabled: isAuthenticated,
  });
  const code = data?.referral?.code ?? null;

  const origin = typeof window !== "undefined" ? window.location.origin : "https://thecosign.app";
  const url = useMemo(() => {
    const params = new URLSearchParams();
    if (code) params.set("ref", code);
    if (teamMemberId) params.set("tm", teamMemberId);
    const qs = params.toString();
    return `${origin}/campaigns/${campaignId}${qs ? `?${qs}` : ""}`;
  }, [origin, campaignId, code, teamMemberId]);

  const shareText = `Cosign this campaign: ${campaignTitle}`;
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [showEmbed, setShowEmbed] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);

  useEffect(() => {
    setCanNativeShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  useEffect(() => {
    let active = true;
    import("qrcode")
      .then((QR) =>
        QR.toDataURL(url, { width: 512, margin: 1, color: { dark: "#0f1115", light: "#ffffff" } }),
      )
      .then((dataUrl) => {
        if (active) setQr(dataUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [url]);

  const copy = async (value: string, label = "Link copied") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(label);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Could not copy");
    }
  };

  const nativeShare = async () => {
    try {
      await navigator.share({ title: campaignTitle, text: shareText, url });
    } catch {
      /* user cancelled */
    }
  };

  const embedCode = `<iframe src="${origin}/embed/${campaignId}" width="100%" height="260" style="border:0;border-radius:16px;overflow:hidden" title="${campaignTitle} on Cosign" loading="lazy"></iframe>`;

  return (
    <div className="mt-10 rounded-2xl border bg-card p-5">
      <h3 className="flex items-center gap-2 text-base font-semibold text-card-foreground">
        <Share2 className="h-4 w-4 text-primary" /> Share this campaign
      </h3>
      {isAuthenticated ? (
        <p className="mt-1 text-xs text-muted-foreground">
          Your personal referral code is attached — every click and cosign from your link is tracked back to you.
        </p>
      ) : (
        <p className="mt-1 text-xs text-muted-foreground">
          <Link to="/auth" className="text-primary hover:underline">Sign up</Link> to get a personal referral link and earn from sharing.
        </p>
      )}

      <div className="mt-3 flex gap-2">
        <Input readOnly value={url} className="text-xs" />
        <Button variant="outline" size="sm" onClick={() => copy(url)} className="gap-1">
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {canNativeShare && (
          <Button size="sm" onClick={nativeShare} className="gap-1">
            <Share2 className="h-3.5 w-3.5" /> Share
          </Button>
        )}
        <ShareLink
          href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(url)}`}
          icon={<Twitter className="h-3 w-3" />}
          label="X"
        />
        <ShareLink
          href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}&quote=${encodeURIComponent(shareText)}`}
          icon={<Facebook className="h-3 w-3" />}
          label="Facebook"
        />
        <ShareLink
          href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${url}`)}`}
          icon={<MessageCircle className="h-3 w-3" />}
          label="WhatsApp"
        />
        <ShareLink
          href={`sms:?&body=${encodeURIComponent(`${shareText} ${url}`)}`}
          icon={<Link2 className="h-3 w-3" />}
          label="Text"
        />
        <ShareLink
          href={`mailto:?subject=${encodeURIComponent(shareText)}&body=${encodeURIComponent(`${shareText}\n\n${url}`)}`}
          icon={<Mail className="h-3 w-3" />}
          label="Email"
        />
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-[auto_1fr]">
        {qr && (
          <div className="rounded-xl border bg-background p-3">
            <img src={qr} alt="QR code linking to this campaign" className="h-32 w-32" />
            <a
              href={qr}
              download={`cosign-${campaignId}.png`}
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              <Download className="h-3 w-3" /> Download QR
            </a>
          </div>
        )}
        <div className="text-xs text-muted-foreground">
          <p className="flex items-center gap-1 font-medium text-foreground">
            <QrCode className="h-3.5 w-3.5" /> Print it, post it, pass it around
          </p>
          <p className="mt-1">
            The QR code carries your referral link, so scans from flyers, events, or a story post still count toward you.
          </p>
          <button
            type="button"
            onClick={() => setShowEmbed((v) => !v)}
            className="mt-3 inline-flex items-center gap-1 rounded-md border border-input bg-background px-3 py-2 text-xs hover:bg-accent"
          >
            <Code2 className="h-3 w-3" /> {showEmbed ? "Hide embed code" : "Embed on a website"}
          </button>
          {showEmbed && (
            <div className="mt-2">
              <textarea
                readOnly
                value={embedCode}
                rows={3}
                className="w-full rounded-md border bg-background p-2 font-mono text-[11px] text-foreground"
              />
              <Button variant="outline" size="sm" className="mt-2 gap-1" onClick={() => copy(embedCode, "Embed code copied")}>
                <Copy className="h-3 w-3" /> Copy embed code
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ShareLink({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 rounded-md border border-input bg-background px-3 py-2 text-xs hover:bg-accent"
    >
      {icon} {label}
    </a>
  );
}
