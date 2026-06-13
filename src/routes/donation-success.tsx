import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getCheckoutResult } from "@/lib/checkout.functions";
import { CheckCircle2, Heart, Loader2 } from "lucide-react";
import { z } from "zod";

const search = z.object({ session_id: z.string().optional() });

export const Route = createFileRoute("/donation-success")({
  validateSearch: (s) => search.parse(s),
  head: () => ({
    meta: [
      { title: "Thank you — IGotU" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SuccessPage,
});

function SuccessPage() {
  const { session_id } = Route.useSearch();
  const fetchResult = useServerFn(getCheckoutResult);

  const { data, isLoading } = useQuery({
    queryKey: ["checkout-result", session_id],
    queryFn: () => fetchResult({ data: { session_id: session_id! } }),
    enabled: !!session_id,
    refetchInterval: (q) =>
      q.state.data?.donation?.status === "paid" ? false : 1500,
  });

  if (!session_id) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-bold">Missing session</h1>
        <Link to="/browse" className="mt-4 inline-block text-primary hover:underline">
          Browse campaigns
        </Link>
      </div>
    );
  }

  if (isLoading || !data?.donation) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const d = data.donation;
  const total = Number(d.amount) + Number(d.tip_amount);
  const pending = d.status !== "paid";

  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <div className="rounded-2xl border bg-card p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
          {pending ? (
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
          ) : (
            <CheckCircle2 className="h-8 w-8 text-primary" />
          )}
        </div>
        <h1 className="mt-4 text-2xl font-bold text-foreground">
          {pending ? "Finalizing your donation…" : "Thank you for your donation!"}
        </h1>
        {d.campaign && (
          <p className="mt-1 text-muted-foreground">
            Your contribution to{" "}
            <Link
              to="/campaigns/$campaignId"
              params={{ campaignId: d.campaign.id }}
              className="text-primary hover:underline"
            >
              {d.campaign.title}
            </Link>{" "}
            has been received.
          </p>
        )}

        <div className="mt-6 rounded-xl border bg-background p-5 text-left">
          <h2 className="text-sm font-semibold text-muted-foreground">Receipt</h2>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-foreground">Campaign donation</dt>
              <dd className="font-semibold text-foreground">
                ${Number(d.amount).toFixed(2)}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-foreground">
                Platform tip{" "}
                <span className="text-xs text-muted-foreground">(IGotU)</span>
              </dt>
              <dd className="font-semibold text-foreground">
                ${Number(d.tip_amount).toFixed(2)}
              </dd>
            </div>
            <div className="mt-3 flex justify-between border-t pt-3">
              <dt className="font-semibold text-foreground">Total charged</dt>
              <dd className="font-bold text-primary">${total.toFixed(2)}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            100% of the campaign donation goes to the campaign creator. The platform tip
            supports IGotU and is collected as a separate line item.
          </p>
        </div>

        <div className="mt-6 flex justify-center gap-3">
          <Link
            to="/browse"
            className="inline-flex items-center gap-1 rounded-md border px-4 py-2 text-sm font-medium hover:bg-secondary"
          >
            <Heart className="h-4 w-4" /> Browse more campaigns
          </Link>
        </div>
      </div>
    </div>
  );
}
