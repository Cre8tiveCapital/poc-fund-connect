import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getTopSharers } from "@/lib/growth.functions";
import { TrendingUp } from "lucide-react";

export function TopSharers({ campaignId }: { campaignId: string }) {
  const fetchSharers = useServerFn(getTopSharers);
  const { data } = useQuery({
    queryKey: ["top-sharers", campaignId],
    queryFn: () => fetchSharers({ data: { campaign_id: campaignId } }),
  });

  const sharers = (data?.sharers ?? []).filter((s) => s.clicks > 0 || s.donations > 0);
  if (sharers.length === 0) return null;

  return (
    <div className="mt-4 rounded-xl border bg-background p-3 sm:p-4">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
        <TrendingUp className="h-3.5 w-3.5 text-primary" /> Top sharers
      </p>
      <ul className="mt-2 space-y-1.5">
        {sharers.slice(0, 5).map((s, i) => (
          <li key={i} className="flex items-center justify-between gap-2 text-xs sm:text-sm">
            <span className="min-w-0 truncate text-muted-foreground">{s.name}</span>
            <span className="shrink-0 font-medium text-foreground">
              {s.clicks} click{s.clicks === 1 ? "" : "s"} · {s.donations} cosign{s.donations === 1 ? "" : "s"} · ${s.amount.toLocaleString("en-US")}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
