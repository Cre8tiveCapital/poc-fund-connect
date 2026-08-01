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
      { property: "og:url", content: "https://cosign.me/trust-and-safety" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Trust & Safety on Cosign" },
      { name: "twitter:description", content: "Payments, verification, moderation, and reporting." },
    ],
    links: [{ rel: "canonical", href: "https://cosign.me/trust-and-safety" }],
  }),
  component: TrustPage,
});

function TrustPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight text-foreground">Trust & Safety</h1>
      <div className="mt-6 space-y-4 text-muted-foreground">
        <h2 className="text-2xl font-semibold text-foreground">Payments</h2>
        <p>All donations are processed by Stripe. Cosign never sees or stores your card details.</p>
        <h2 className="text-2xl font-semibold text-foreground">Verification</h2>
        <p>Every POC-Owned or Community Campaign badge is subject to community reporting and internal review.</p>
        <h2 className="text-2xl font-semibold text-foreground">Reporting content</h2>
        <p>Every campaign, update, and comment has a report button. Reported items are hidden pending review.</p>
        <h2 className="text-2xl font-semibold text-foreground">Refunds & disputes</h2>
        <p>Because donations are voluntary contributions, they are generally non-refundable. If you believe a campaign is fraudulent, contact us immediately at safety@cosign.me.</p>
        <h2 className="text-2xl font-semibold text-foreground">Data protection</h2>
        <p>We store the minimum necessary: your email, your campaigns, and Stripe session identifiers. We do not sell your data.</p>
      </div>
    </div>
  );
}
