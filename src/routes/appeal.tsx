import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { submitAppeal, myAppeals } from "@/lib/moderation.functions";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Loader2, ShieldQuestion } from "lucide-react";

export const Route = createFileRoute("/appeal")({
  head: () => ({
    meta: [
      { title: "Appeal a Moderation Decision — Cosign" },
      {
        name: "description",
        content:
          "Think we removed your content by mistake? Submit an appeal and a human reviewer at Cosign will take another look.",
      },
      { property: "og:title", content: "Appeal a Moderation Decision — Cosign" },
      {
        property: "og:description",
        content: "Ask a human at Cosign to re-review content that was removed from the platform.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AppealPage,
});

const CONTENT_TYPES = ["Campaign", "Comment", "Creator Update", "Profile Name", "Photo"] as const;

function AppealPage() {
  const { isAuthenticated, loading } = useAuth();
  const submitFn = useServerFn(submitAppeal);
  const listFn = useServerFn(myAppeals);

  const [contentType, setContentType] = useState<string>("");
  const [description, setDescription] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const { data, refetch } = useQuery({
    queryKey: ["my-appeals"],
    queryFn: () => listFn(),
    enabled: isAuthenticated,
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contentType) {
      toast.error("Pick the type of content you're appealing");
      return;
    }
    setSubmitting(true);
    try {
      await submitFn({
        data: {
          content_type: contentType as (typeof CONTENT_TYPES)[number],
          content_description: description.trim(),
          appeal_reason: reason.trim(),
        },
      });
      toast.success("Appeal submitted — a human will review it.");
      setContentType("");
      setDescription("");
      setReason("");
      refetch();
    } catch (err: any) {
      toast.error(err.message || "Could not submit your appeal");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-foreground">Sign in to appeal</h1>
          <p className="mt-2 text-muted-foreground">
            Appeals are tied to your account so we can restore the right content.
          </p>
          <Link to="/auth">
            <Button className="mt-4">Sign In</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen px-4 py-12 sm:px-6">
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center gap-2">
          <ShieldQuestion className="h-6 w-6 text-primary" />
          <h1 className="text-3xl font-bold text-foreground">Appeal a decision</h1>
        </div>
        <p className="mt-2 text-muted-foreground">
          Our automated safety check isn't perfect, and cultural language sometimes gets caught in filters
          it never should. Tell us what happened and a human will take another look.
        </p>

        <form onSubmit={submit} className="mt-8 space-y-5 rounded-2xl border bg-card p-6">
          <div>
            <Label htmlFor="appeal-type">Type of content being appealed</Label>
            <Select value={contentType} onValueChange={setContentType}>
              <SelectTrigger id="appeal-type" className="mt-1">
                <SelectValue placeholder="Select content type" />
              </SelectTrigger>
              <SelectContent>
                {CONTENT_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label htmlFor="appeal-desc">Brief description of the content that was removed</Label>
            <Textarea
              id="appeal-desc"
              className="mt-1"
              rows={3}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. My campaign photo of our block party outside the shop"
              required
            />
            <p className="mt-1 text-right text-xs text-muted-foreground">{description.length}/500</p>
          </div>

          <div>
            <Label htmlFor="appeal-reason">Why do you believe the removal was a mistake?</Label>
            <Textarea
              id="appeal-reason"
              className="mt-1"
              rows={5}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Give us the context the filter missed."
              required
            />
            <p className="mt-1 text-right text-xs text-muted-foreground">{reason.length}/500</p>
          </div>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Submit appeal"}
          </Button>
        </form>

        {(data?.appeals?.length ?? 0) > 0 && (
          <div className="mt-10">
            <h2 className="text-lg font-semibold text-foreground">Your appeals</h2>
            <div className="mt-3 space-y-3">
              {data!.appeals.map((a: any) => (
                <div key={a.id} className="rounded-xl border bg-card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-foreground">{a.content_type}</p>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        !a.admin_decision
                          ? "bg-secondary text-muted-foreground"
                          : a.admin_decision === "overturned"
                            ? "bg-primary/10 text-primary"
                            : "bg-destructive/10 text-destructive"
                      }`}
                    >
                      {!a.admin_decision
                        ? "Pending review"
                        : a.admin_decision === "overturned"
                          ? "Approved — content restored"
                          : "Decision stands"}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">{a.content_description}</p>
                  <p className="mt-1 text-xs text-muted-foreground/70">
                    {new Date(a.created_at).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
