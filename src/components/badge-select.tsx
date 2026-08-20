import { Label } from "@/components/ui/label";
import { Verified, Users } from "lucide-react";

export type BadgeChoice = "none" | "poc" | "community";

/**
 * Mutually exclusive verification selector. A campaign is either self-verified
 * POC-owned, an ally-run Community Campaign, or neither — never both.
 */
export function BadgeSelect({
  value,
  onChange,
  locked,
}: {
  value: BadgeChoice;
  onChange: (v: BadgeChoice) => void;
  locked?: boolean;
}) {
  const options: {
    value: BadgeChoice;
    title: string;
    desc: string;
    icon?: React.ReactNode;
  }[] = [
    {
      value: "poc",
      title: "POC-Owned",
      desc: "I am the Black or POC individual this campaign is for, or I own the business/organization raising funds.",
      icon: <Verified className="h-4 w-4 text-gold" />,
    },
    {
      value: "community",
      title: "Community Campaign",
      desc: "I am fundraising on behalf of a Black or POC individual, family, or cause as an ally.",
      icon: <Users className="h-4 w-4 text-community" />,
    },
    {
      value: "none",
      title: "No badge",
      desc: "Neither of the above applies to this campaign.",
    },
  ];

  return (
    <div className="space-y-3 rounded-xl border border-dashed bg-secondary/30 p-4">
      <div>
        <Label>Verification</Label>
        <p className="text-xs text-muted-foreground">
          Choose one. Badges are self-declared and reviewed by our safety team when reported.
        </p>
      </div>
      {locked && (
        <p className="rounded-md bg-destructive/10 p-2 text-xs text-destructive">
          This campaign's badge was removed by our safety team. Email safety@thecosign.app to appeal.
        </p>
      )}
      <div className="space-y-2">
        {options.map((o) => (
          <label
            key={o.value}
            className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
              value === o.value ? "border-primary bg-background" : "bg-background/50"
            } ${locked ? "pointer-events-none opacity-60" : ""}`}
          >
            <input
              type="radio"
              name="badge-choice"
              className="mt-1 h-4 w-4 accent-current"
              checked={value === o.value}
              disabled={locked}
              onChange={() => onChange(o.value)}
            />
            <span>
              <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                {o.icon}
                {o.title}
              </span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{o.desc}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Falsely claiming verification is a violation of our Terms and may result in badge removal
        and campaign suspension.
      </p>
    </div>
  );
}
