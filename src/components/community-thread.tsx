import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getThread,
  postSupporterMessage,
  postCreatorUpdate,
  reportComment,
} from "@/lib/thread.functions";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { MessageSquare, Megaphone, Flag, Loader2 } from "lucide-react";
import { Link } from "@tanstack/react-router";

type Comment = {
  id: string;
  campaign_id: string;
  author_name: string;
  body: string;
  kind: string;
  created_at: string;
};

const REASONS = ["Spam", "Harassment", "Hate speech", "Off-topic", "Other"];

export function CommunityThread({
  campaignId,
  isCreator,
}: {
  campaignId: string;
  isCreator: boolean;
}) {
  const { isAuthenticated } = useAuth();
  const fetchThread = useServerFn(getThread);
  const postMsg = useServerFn(postSupporterMessage);
  const postUpdate = useServerFn(postCreatorUpdate);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["thread", campaignId],
    queryFn: () => fetchThread({ data: { campaign_id: campaignId } }),
  });

  const [msg, setMsg] = useState("");
  const [update, setUpdate] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["thread", campaignId] });

  const submitMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msg.trim()) return;
    setSubmitting(true);
    try {
      await postMsg({ data: { campaign_id: campaignId, body: msg.trim() } });
      setMsg("");
      toast.success("Message posted");
      invalidate();
    } catch (err: any) {
      toast.error(err.message || "Could not post");
    } finally {
      setSubmitting(false);
    }
  };

  const submitUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!update.trim()) return;
    setSubmitting(true);
    try {
      await postUpdate({ data: { campaign_id: campaignId, body: update.trim() } });
      setUpdate("");
      toast.success("Update posted");
      invalidate();
    } catch (err: any) {
      toast.error(err.message || "Could not post update");
    } finally {
      setSubmitting(false);
    }
  };

  const comments: Comment[] = data?.comments ?? [];

  return (
    <div className="mt-10">
      <div className="flex items-center gap-2">
        <MessageSquare className="h-5 w-5 text-primary" />
        <h2 className="text-lg font-semibold text-foreground">Community thread</h2>
      </div>

      {isCreator && (
        <form onSubmit={submitUpdate} className="mt-4 rounded-xl border bg-card p-4">
          <Label htmlFor="creator-update" className="flex items-center gap-1 text-sm font-medium">
            <Megaphone className="h-4 w-4 text-primary" /> Post an update to your supporters
          </Label>
          <Textarea
            id="creator-update"
            rows={3}
            className="mt-2"
            placeholder="Share progress, thank donors, or ask for help spreading the word..."
            value={update}
            onChange={(e) => setUpdate(e.target.value)}
            maxLength={2000}
          />
          <div className="mt-2 flex justify-end">
            <Button type="submit" size="sm" disabled={submitting || !update.trim()}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Post update"}
            </Button>
          </div>
        </form>
      )}

      {isAuthenticated ? (
        !isCreator && (
          <form onSubmit={submitMessage} className="mt-4 rounded-xl border bg-card p-4">
            <Label htmlFor="supporter-msg" className="text-sm font-medium">
              Leave a message of support
            </Label>
            <Textarea
              id="supporter-msg"
              rows={2}
              className="mt-2"
              placeholder="Say something kind..."
              value={msg}
              onChange={(e) => setMsg(e.target.value)}
              maxLength={1000}
            />
            <div className="mt-2 flex justify-end">
              <Button type="submit" size="sm" disabled={submitting || !msg.trim()}>
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Post message"}
              </Button>
            </div>
          </form>
        )
      ) : (
        <div className="mt-4 rounded-xl border border-dashed bg-card p-4 text-sm text-muted-foreground">
          <Link to="/auth" className="text-primary hover:underline">
            Sign in
          </Link>{" "}
          to leave a message of support.
        </div>
      )}

      <div className="mt-6 space-y-3">
        {isLoading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : comments.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No messages yet — be the first to cosign this.
          </p>
        ) : (
          comments.map((c) => <ThreadItem key={c.id} comment={c} />)
        )}
      </div>
    </div>
  );
}

function ThreadItem({ comment }: { comment: Comment }) {
  const isUpdate = comment.kind === "creator_update";
  const isDonor = comment.kind === "donor_message";
  return (
    <div
      className={`rounded-xl border p-4 ${
        isUpdate ? "border-primary/40 bg-primary/5" : "bg-card"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-foreground">
            {isUpdate ? `Update from ${comment.author_name}` : comment.author_name}
            {isDonor && (
              <span className="ml-2 rounded-full bg-gold/10 px-2 py-0.5 text-xs font-medium text-gold">
                cosigned
              </span>
            )}
          </p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{comment.body}</p>
          <p className="mt-2 text-xs text-muted-foreground/70">
            {new Date(comment.created_at).toLocaleString()}
          </p>
        </div>
        <ReportCommentButton commentId={comment.id} />
      </div>
    </div>
  );
}

function ReportCommentButton({ commentId }: { commentId: string }) {
  const { isAuthenticated } = useAuth();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const reportFn = useServerFn(reportComment);

  if (!isAuthenticated) return null;

  const submit = async () => {
    setSubmitting(true);
    try {
      await reportFn({ data: { comment_id: commentId, reason, note: note || undefined } });
      toast.success("Report submitted");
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
          className="text-muted-foreground/60 hover:text-destructive"
          aria-label="Report"
        >
          <Flag className="h-4 w-4" />
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Report this message</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label htmlFor="cr-reason">Reason</Label>
            <select
              id="cr-reason"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            >
              {REASONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="cr-note">Additional context (optional)</Label>
            <Input
              id="cr-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={submitting}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Submit report"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
