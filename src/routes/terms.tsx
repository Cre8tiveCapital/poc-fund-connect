import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — Cosign" },
      { name: "description", content: "The terms governing use of Cosign." },
      { property: "og:title", content: "Terms of Service — Cosign" },
      { property: "og:description", content: "The terms governing use of Cosign." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://thecosign.app/terms" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Terms of Service — Cosign" },
      { name: "twitter:description", content: "The terms governing use of Cosign." },
    ],
    links: [{ rel: "canonical", href: "https://thecosign.app/terms" }],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight text-foreground">Terms of Service</h1>
      <div className="mt-6 space-y-4 text-muted-foreground">
        <p>By using Cosign you agree to these terms. If you don't agree, please don't use the platform.</p>
        <h2 className="text-2xl font-semibold text-foreground">Accounts</h2>
        <p>You are responsible for your account and for keeping your login credentials secure. You must be at least 18 years old to create a campaign.</p>
        <h2 className="text-2xl font-semibold text-foreground">Campaigns</h2>
        <p>Creators are responsible for the accuracy of their campaigns, for delivering on any promises they make, and for their own compliance with applicable solicitation and fundraising laws in their jurisdiction.</p>
        <h2 className="text-2xl font-semibold text-foreground">Donations</h2>
        <p>Donations are voluntary contributions and generally non-refundable. Cosign is a platform connecting creators and donors; we are not responsible for how campaign funds are used once they reach a creator, and we make no guarantees about campaign outcomes.</p>
        <h2 className="text-2xl font-semibold text-foreground">Prohibited use</h2>
        <p>No fraud, no hate speech, no illegal activity, no impersonation, no misuse of the POC-Owned or Community badges.</p>
        <h2 className="text-2xl font-semibold text-foreground">Changes to these terms</h2>
        <p>We may update these terms at any time. Continued use of the platform after changes are posted constitutes your acceptance of the updated terms. We'll notify registered users of significant changes by email.</p>
        <h2 className="text-2xl font-semibold text-foreground">Contact</h2>
        <p>Questions? Email <a className="text-primary hover:underline" href="mailto:legal@thecosign.app">legal@thecosign.app</a>.</p>
      </div>
    </div>
  );
}
