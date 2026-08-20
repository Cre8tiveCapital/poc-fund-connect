import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { recordMilestone } from "@/lib/growth.functions";
import { Button } from "@/components/ui/button";
import { PartyPopper, Download } from "lucide-react";

const TIERS = [25, 50, 75, 100] as const;

export function MilestoneCelebration({
  campaignId,
  campaignTitle,
  raised,
  goal,
  milestoneReached,
}: {
  campaignId: string;
  campaignTitle: string;
  raised: number;
  goal: number;
  milestoneReached: number;
}) {
  const record = useServerFn(recordMilestone);
  const firedRef = useRef(false);
  const [celebrating, setCelebrating] = useState<number | null>(null);
  const [graphic, setGraphic] = useState<string | null>(null);

  const percent = useMemo(
    () => (goal > 0 ? Math.floor((raised / goal) * 100) : 0),
    [raised, goal],
  );
  const current = useMemo(
    () => [...TIERS].reverse().find((t) => percent >= t) ?? null,
    [percent],
  );

  useEffect(() => {
    if (firedRef.current || current === null) return;
    if (milestoneReached >= current) return;
    firedRef.current = true;
    setCelebrating(current);
    import("canvas-confetti")
      .then((m) => {
        const confetti = m.default;
        confetti({ particleCount: 120, spread: 80, origin: { y: 0.3 } });
        setTimeout(() => confetti({ particleCount: 80, spread: 100, origin: { y: 0.4 } }), 400);
      })
      .catch(() => {});
    record({ data: { campaign_id: campaignId, milestone: current } }).catch(() => {});
  }, [current, milestoneReached, campaignId, record]);

  const highest = current;
  if (highest === null) return null;

  const makeGraphic = () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1080;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
    grad.addColorStop(0, "#0f1115");
    grad.addColorStop(1, "#12352f");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1080);
    ctx.fillStyle = "#e2a72b";
    ctx.font = "bold 180px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`${highest}%`, 540, 460);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 54px sans-serif";
    ctx.fillText("FUNDED", 540, 540);
    ctx.font = "40px sans-serif";
    const words = campaignTitle.split(" ");
    let line = "";
    let y = 660;
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > 880) {
        ctx.fillText(line, 540, y);
        y += 56;
        line = w;
      } else line = test;
    }
    if (line) ctx.fillText(line, 540, y);
    ctx.fillStyle = "#9fb3ad";
    ctx.font = "36px sans-serif";
    ctx.fillText("thecosign.app", 540, 980);
    setGraphic(canvas.toDataURL("image/png"));
  };

  return (
    <div className="mt-6 rounded-2xl border border-gold/40 bg-gold/10 p-4 sm:p-5">
      <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <PartyPopper className="h-4 w-4 text-gold" />
        {highest === 100
          ? "Fully funded! This campaign hit its goal 🎉"
          : `${highest}% funded — this community is showing up.`}
      </p>
      {celebrating !== null && (
        <p className="mt-1 text-xs text-muted-foreground">Milestone just unlocked. Share it and keep the momentum going.</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" className="min-h-11 w-full gap-1 sm:w-auto" onClick={makeGraphic}>
          <Download className="h-3 w-3" /> Create milestone graphic
        </Button>
        {graphic && (
          <a
            href={graphic}
            download={`cosign-${highest}-percent.png`}
            className="inline-flex min-h-11 items-center text-xs font-medium text-primary hover:underline"
          >
            Download image
          </a>
        )}
      </div>
      {graphic && (
        <img src={graphic} alt={`${highest}% funded milestone`} className="mt-3 w-32 rounded-xl border sm:w-40" />
      )}
    </div>
  );
}
