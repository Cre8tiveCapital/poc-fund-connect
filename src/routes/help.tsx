import { createFileRoute } from "@tanstack/react-router";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

export const Route = createFileRoute("/help")({
  head: () => ({
    meta: [
      { title: "Help Center — Cosign" },
      { name: "description", content: "Answers to common questions about donating, starting a campaign, and getting paid." },
      { property: "og:title", content: "Help Center — Cosign" },
      { property: "og:description", content: "Common questions about donating, starting a campaign, and getting paid on Cosign." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://thecosign.app/help" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Help Center — Cosign" },
      { name: "twitter:description", content: "Common questions about Cosign." },
    ],
    links: [{ rel: "canonical", href: "https://thecosign.app/help" }],
  }),
  component: HelpPage,
});

const creatorFaqs = [
  { q: "How do I start a campaign?", a: "Sign in, click Start a Campaign, fill in the details, and publish. You can edit anything later from your dashboard." },
  { q: "How do donations get to me?", a: "Donations are collected through Stripe and paid out to your connected Stripe account on the standard payout schedule." },
  { q: "How is a campaign verified as POC-owned?", a: "Creators self-attest at creation time. The community can report the badge, and three or more reports trigger review." },
  { q: "Can I edit or delete my campaign?", a: "Yes. From your dashboard you can edit any field, upload photos, add a video, or delete the campaign entirely." },
];

const donorFaqs = [
  { q: "What fees does Cosign charge?", a: "Cosign relies on optional tips from donors. Stripe processing fees still apply to every donation." },
  { q: "How do I report something?", a: "Every campaign, comment, and update has a report button. For urgent issues email safety@thecosign.app." },
];

const faqSections = [
  { title: "For Donors", faqs: donorFaqs },
  { title: "For Creators", faqs: creatorFaqs },
];

function HelpPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight text-foreground">Help Center</h1>
      <p className="mt-2 text-muted-foreground">Can't find your answer? <a href="/contact" className="text-primary hover:underline">Contact us</a>.</p>
      {faqSections.map((section) => (
        <section key={section.title} aria-label={section.title} className="mt-10">
          <h2 className="text-2xl font-semibold text-foreground">{section.title}</h2>
          <Accordion type="single" collapsible className="mt-4">
            {section.faqs.map((f) => (
              <AccordionItem key={f.q} value={f.q}>
                <AccordionTrigger className="text-left">{f.q}</AccordionTrigger>
                <AccordionContent className="text-muted-foreground">{f.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      ))}
    </div>
  );
}
