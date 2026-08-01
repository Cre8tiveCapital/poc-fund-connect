import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getDonorWall, moderateDonorMessage } from "@/lib/growth.functions";
import { Button } from "@/components/ui/button";
import { EyeOff, Eye, Heart } from "lucide-react";
import { toast } from "sonner";

export function DonorWall({ campaignId, isCreator }: { campaignId: string; isCreator: boolean }) {
  const fetchWall = useServerFn(getDonorWall);
  const moderate = useServerFn(moderateDonorMessage);
  const qc = useQueryClient();

  const { data } = useQuery({
    queryKey: ["donor-wall", campaignId],
    queryFn: () => fetchWall({ data: { campaign_id: campaignId } }),
  });

  const donors = data?.donors ?? [];
  if (donors.length === 0) return null;

  const toggle = async (id: string, hidden: boolean) => {
    try {
      await moderate({ data: { donation_id: id, hidden } });
      qc.invalidateQueries({ queryKey: ["donor-wall", campaignId] });
      toast.success(hidden ? "Message hidden" : "Message restored");
    } catch (e) {
      toast.error((e as Error).message || "Could not update message");
    }
  };

  return (
    <section className="mt-10">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
        <Heart className="h-4 w-4 text-primary" /> Donor wall
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">Everyone who has cosigned this campaign.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {donors.map((d) => (
          <div key={d.id} className="rounded-xl border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-card-foreground">{d.name}</p>
                <p className="text-[11px] text-muted-foreground">
                  {new Date(d.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                </p>
              </div>
              {d.amount !== null && (
                <span className="shrink-0 text-sm font-semibold text-primary">
                  ${Number(d.amount).toLocaleString("en-US")}
                </span>
              )}
            </div>
            {d.message && (
              <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{d.message}</p>
            )}
            {isCreator && d.has_message && (
              <Button
                variant="ghost"
                size="sm"
                className="mt-2 h-7 gap-1 px-2 text-xs"
                onClick={() => toggle(d.id, !d.message_hidden)}
              >
                {d.message_hidden ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                {d.message_hidden ? "Show message" : "Hide message"}
              </Button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
