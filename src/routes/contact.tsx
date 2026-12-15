import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact — Cosign" },
      { name: "description", content: "Get in touch with the Cosign team." },
      { property: "og:title", content: "Contact — Cosign" },
      { property: "og:description", content: "Get in touch with the Cosign team." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://thecosign.app/contact" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Contact — Cosign" },
      { name: "twitter:description", content: "Get in touch with the Cosign team." },
    ],
    links: [{ rel: "canonical", href: "https://thecosign.app/contact" }],
  }),
  component: ContactPage,
});

function ContactPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("General questions");
  const [message, setMessage] = useState("");
  const [hp, setHp] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (hp) return; // honeypot
    const body = `From: ${name} <${email}>\n\n${message}`;
    window.location.href = `mailto:hello@thecosign.app?subject=${encodeURIComponent(subject + " — Contact from " + name)}&body=${encodeURIComponent(body)}`;
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <h1 className="text-4xl font-bold tracking-tight text-foreground">Contact</h1>
      <p className="mt-2 text-muted-foreground">General questions: <a className="text-primary hover:underline" href="mailto:hello@thecosign.app">hello@thecosign.app</a>. Trust & Safety: <a className="text-primary hover:underline" href="mailto:safety@thecosign.app">safety@thecosign.app</a>.</p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        <input type="text" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} className="hidden" aria-hidden="true" />
        <div>
          <Label htmlFor="name">Name</Label>
          <Input id="name" required value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="subject">Subject</Label>
          <select
            id="subject"
            name="subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="General questions">General questions</option>
            <option value="Trust & Safety">Trust &amp; Safety</option>
          </select>
        </div>
        <div>
          <Label htmlFor="msg">Message</Label>
          <Textarea id="msg" required rows={6} value={message} onChange={(e) => setMessage(e.target.value)} />
        </div>
        <Button type="submit" className="w-full">Send message</Button>
      </form>
    </div>
  );
}
