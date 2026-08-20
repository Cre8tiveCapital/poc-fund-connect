import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { reportBadge } from "@/lib/thread.functions";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Flag, Loader2 } from "lucide-react";

const REASONS = ["Misrepresentation", "Spam", "Other"];

export function ReportBadgeButton({
  campaignId,
  isCreator,
}: {
  campaignId: string;
  isCreator?: boolean;
}) {
  const { isAuthenticated } = useAuth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const reportFn = useServerFn(reportBadge);

  // Only signed-in users who are not the campaign creator can report a badge.
  if (!isAuthenticated || isCreator) return null;

  const submit = async () => {
    setSubmitting(true);
    try {
      await reportFn({
        data: { campaign_id: campaignId, reason, note: note || undefined },
      });
      // Never surface the running report total to the reporter.
      toast.success(
        "Your report has been received. Our team reviews all reports within 48 hours.",
      );
      setOpen(false);
      setNote("");
    } catch (err: any) {
      toast.error(err.message || "Could not submit report");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground hover:text-destructive"
        >
          <Flag className="h-3 w-3" /> Report Badge
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Report this badge</DialogTitle>
          <DialogDescription>
            Help us keep verification badges trustworthy. Reports go to our safety team.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label htmlFor="br-reason">Reason</Label>
            <select
              id="br-reason"
              className="mt-1 min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            >
              {REASONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="br-note">Notes (optional)</Label>
            <Textarea
              id="br-note"
              rows={4}
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 500))}
              maxLength={500}
            />
            <p className="mt-1 text-xs text-muted-foreground">{note.length}/500</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={submitting}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Submit Report"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
