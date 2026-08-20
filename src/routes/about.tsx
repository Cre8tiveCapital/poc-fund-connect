import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: "About Cosign — Built for Black & POC Communities" },
      { name: "description", content: "Cosign is crowdfunding where every donation is a public endorsement of Black and POC-owned campaigns." },
      { property: "og:title", content: "About Cosign" },
      { property: "og:description", content: "Crowdfunding built for Black and POC-owned campaigns." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://thecosign.app/about" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "About Cosign" },
      { name: "twitter:description", content: "Crowdfunding built for Black and POC-owned campaigns." },
    ],
    links: [{ rel: "canonical", href: "https://thecosign.app/about" }],
  }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight text-foreground">About Cosign</h1>
      <div className="prose prose-invert mt-6 space-y-4 text-muted-foreground">
        <p>Cosign is crowdfunding built for Black and POC communities. Every campaign on our platform is a story, a dream, or a moment of need — and every donation is a public endorsement of it.</p>
        <p>We built Cosign because the traditional crowdfunding world often overlooks or underestimates campaigns from Black and POC-owned creators. The cosign was always there in our communities — we just gave it a platform.</p>
        <p>When you donate on Cosign, you're doing more than sending money. You're publicly saying "I've got them." That signal matters, both to the creator and to everyone else who sees the campaign.</p>
        <h2 className="text-2xl font-semibold text-foreground">Our mission</h2>
        <p>To make sure that community-backed fundraising is visible, credible, and celebrated — one cosign at a time.</p>
      </div>
    </div>
  );
}
