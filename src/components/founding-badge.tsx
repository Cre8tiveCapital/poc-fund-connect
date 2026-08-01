import { Star } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export function FoundingBadge({ size = "sm" }: { size?: "sm" | "md" }) {
  const cls =
    size === "md"
      ? "gap-1.5 px-3 py-1 text-xs"
      : "gap-1 px-2 py-0.5 text-[10px]";
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            className={`inline-flex items-center rounded-full font-semibold ${cls}`}
            style={{
              background: "linear-gradient(135deg,#7a5a12,#c9a24a)",
              color: "#fffbe6",
              boxShadow: "0 0 0 1px rgba(0,0,0,0.15)",
            }}
          >
            <Star className="h-3 w-3 shrink-0 fill-current" /> <span className="whitespace-nowrap">Founding Cosigner</span>
          </span>
        </TooltipTrigger>
        <TooltipContent>Founding Cosigner — here from day one.</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
