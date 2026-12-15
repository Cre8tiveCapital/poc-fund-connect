import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { submitAppeal } from "@/lib/moderation.functions";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";


export const Route = createFileRoute("/trust-and-safety")({
  head: () => ({
    meta: [
      { title: "Trust & Safety — Cosign" },
      { name: "description", content: "How Cosign protects donors, creators, and the community — payments, verification, moderation, and reporting." },
      { property: "og:title", content: "Trust & Safety on Cosign" },
      { property: "og:description", content: "Payments, verification, moderation, and reporting on Cosign." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://thecosign.app/trust-and-safety" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Trust & Safety on Cosign" },
      { name: "twitter:description", content: "Payments, verification, moderation, and reporting." },
    ],
    links: [{ rel: "canonical", href: "https://thecosign.app/trust-and-safety" }],
  }),
  component: TrustPage,
});

function TrustPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight text-foreground">Trust & Safety</h1>
      <p className="mt-3 text-lg text-muted-foreground">
        This is a community platform. We protect it like one.
      </p>
      <div className="mt-8 space-y-4 text-muted-foreground">
        <h2 className="text-2xl font-semibold text-foreground">Payments</h2>
        <p>All donations are processed by Stripe. Cosign never sees or stores your card details.</p>
        <h2 className="text-2xl font-semibold text-foreground">Verification</h2>
        <p>Every POC-Owned or Community Campaign badge is subject to community reporting and internal review.</p>
        <h2 className="text-2xl font-semibold text-foreground">Reporting content</h2>
        <p>Every campaign, update, and comment has a report button. Reported items are hidden pending review.</p>
        <h2 className="text-2xl font-semibold text-foreground">Automated moderation</h2>
        <p>
          New campaigns, updates, and thread messages are checked automatically before they go public.
          Clear violations are blocked, borderline posts are held for a human to review, and everything
          else publishes right away. Cultural context matters to us — reclaimed language, AAVE, and
          frank conversation about racism are not violations.
        </p>
        <h2 className="text-2xl font-semibold text-foreground">Refunds & disputes</h2>
        <p>Because donations are voluntary contributions, they are generally non-refundable. If you believe a campaign is fraudulent, contact us immediately at safety@thecosign.app.</p>
        <h2 className="text-2xl font-semibold text-foreground">Data protection</h2>
        <p>We store the minimum necessary: your email, your campaigns, and Stripe session identifiers. We do not sell your data.</p>
      </div>

      <AppealForm />
    </div>
  );
}

function AppealForm() {
  const { isAuthenticated } = useAuth();
  const appealFn = useServerFn(submitAppeal);
  const [contentType, setContentType] = useState("comment");
  const [description, setDescription] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await appealFn({
        data: { content_type: contentType, content_description: description.trim(), appeal_reason: reason.trim() },
      });
      toast.success("Appeal submitted — we'll review it shortly.");
      setDescription("");
      setReason("");
    } catch (err: any) {
      toast.error(err.message || "Could not submit appeal");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-12 rounded-2xl border bg-card p-6">
      <h2 className="text-2xl font-semibold text-foreground">Appeal a removal</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        If something of yours was blocked or hidden and you believe that was wrong, tell us why. A human reads every appeal.
      </p>
      {!isAuthenticated ? (
        <p className="mt-4 text-sm text-muted-foreground">
          <Link to="/auth" className="text-primary hover:underline">Sign in</Link> to submit an appeal.
        </p>
      ) : (
        <form onSubmit={submit} className="mt-4 space-y-3">
          <div>
            <Label htmlFor="appeal-type">What was removed?</Label>
            <select
              id="appeal-type"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={contentType}
              onChange={(e) => setContentType(e.target.value)}
            >
              <option value="comment">A thread message</option>
              <option value="campaign">A campaign</option>
              <option value="campaign_image">A campaign photo</option>
            </select>
          </div>
          <div>
            <Label htmlFor="appeal-desc">Which one? (title or first few words)</Label>
            <Input
              id="appeal-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={300}
              required
            />
          </div>
          <div>
            <Label htmlFor="appeal-reason">Why should this be restored?</Label>
            <Textarea
              id="appeal-reason"
              rows={4}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={1500}
              minLength={10}
              required
            />
          </div>
          <Button type="submit" disabled={busy || reason.trim().length < 10}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Submit appeal"}
          </Button>
        </form>
      )}
    </section>
  );
}

