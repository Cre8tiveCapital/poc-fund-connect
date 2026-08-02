import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getThread,
  getMyCosigns,
  toggleCosign,
  togglePinComment,
  postSupporterMessage,
  postCreatorUpdate,
  reportComment,
} from "@/lib/thread.functions";
import { useAuth } from "@/hooks/use-auth";
import { useIsMobile } from "@/hooks/use-mobile";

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
import {
  MessageSquare,
  Megaphone,
  Flag,
  Loader2,

  Check,

  Reply,
  Pin,
  Flame,
  Coins,
} from "lucide-react";

import { Link } from "@tanstack/react-router";

type Comment = {
  id: string;
  campaign_id: string;
  author_name: string;
  body: string;
  kind: string;
  created_at: string;
  parent_comment_id: string | null;
  is_pinned: boolean;
  cosign_count: number;
  verified_viral_at?: string | null;
  author_is_viral_voice?: boolean;
};


type Node = Comment & { children: Node[] };

const REASONS = ["Spam", "Harassment", "Hate speech", "Off-topic", "Other"];
/** Section 7: a reply to a comment, and a reply to that reply. No deeper. */
const MAX_DEPTH = 2;
/** Mobile: show this many replies before collapsing the rest. */
const MOBILE_VISIBLE_REPLIES = 2;

type SortKey = "top" | "new" | "old";

const SORT_LABELS: Record<SortKey, string> = {
  top: "Most Cosigned",
  new: "Newest",
  old: "Oldest",
};

function buildTree(comments: Comment[]): Node[] {
  const map = new Map<string, Node>();
  comments.forEach((c) => map.set(c.id, { ...c, children: [] }));
  const roots: Node[] = [];
  map.forEach((node) => {
    const parent = node.parent_comment_id ? map.get(node.parent_comment_id) : null;
    if (parent) parent.children.push(node);
    else roots.push(node);
  });
  return roots;
}

/** Sorting applies to top-level comments only; replies stay chronological. */
function sortThread(nodes: Node[], sort: SortKey): Node[] {
  const chrono = (list: Node[]): Node[] =>
    [...list]
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .map((n) => ({ ...n, children: chrono(n.children) }));

  const roots = [...nodes].sort((a, b) => {
    // Viral comments are featured at the very top of the thread.
    const av = !!a.verified_viral_at;
    const bv = !!b.verified_viral_at;
    if (av !== bv) return av ? -1 : 1;
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    if (sort === "top" && a.cosign_count !== b.cosign_count) return b.cosign_count - a.cosign_count;

    const at = new Date(a.created_at).getTime();
    const bt = new Date(b.created_at).getTime();
    return sort === "old" ? at - bt : bt - at;
  });

  return roots.map((n) => ({ ...n, children: chrono(n.children) }));
}


export function CommunityThread({
  campaignId,
  isCreator,
}: {
  campaignId: string;
  isCreator: boolean;
}) {
  const { isAuthenticated } = useAuth();
  const fetchThread = useServerFn(getThread);
  const fetchMyCosigns = useServerFn(getMyCosigns);
  const postMsg = useServerFn(postSupporterMessage);
  const postUpdate = useServerFn(postCreatorUpdate);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["thread", campaignId],
    queryFn: () => fetchThread({ data: { campaign_id: campaignId } }),
  });

  const { data: mine } = useQuery({
    queryKey: ["thread-cosigns", campaignId],
    queryFn: () => fetchMyCosigns({ data: { campaign_id: campaignId } }),
    enabled: isAuthenticated,
  });

  const [msg, setMsg] = useState("");
  const [update, setUpdate] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sort, setSort] = useState<SortKey>("top");

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["thread", campaignId] });
    qc.invalidateQueries({ queryKey: ["thread-cosigns", campaignId] });
  };

  const submitMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msg.trim()) return;
    setSubmitting(true);
    try {
      const res = await postMsg({ data: { campaign_id: campaignId, body: msg.trim() } });
      setMsg("");
      toast.success(res.pending ? "Posted — held for review before it goes public." : "Message posted");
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
      const res = await postUpdate({ data: { campaign_id: campaignId, body: update.trim() } });
      setUpdate("");
      toast.success(res.pending ? "Posted — held for review." : "Update posted");
      invalidate();
    } catch (err: any) {
      toast.error(err.message || "Could not post update");
    } finally {
      setSubmitting(false);
    }
  };

  const comments = (data?.comments ?? []) as Comment[];
  const cosigned = new Set(mine?.cosigned ?? []);
  const tree = useMemo(() => sortThread(buildTree(comments), sort), [comments, sort]);

  return (
    <div className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-primary" />
          <h2 className="text-lg font-semibold text-foreground">
            Community thread
            {comments.length > 0 && (
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {comments.length}
              </span>
            )}
          </h2>
        </div>
        <div className="flex gap-1 text-xs">
          {(["top", "new", "old"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSort(s)}
              className={`rounded-full border px-3 py-1 font-medium transition-colors ${
                sort === s
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {SORT_LABELS[s]}
            </button>
          ))}
        </div>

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
        ) : tree.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No messages yet — be the first to cosign this.
          </p>
        ) : (
          tree.map((n) => (
            <ThreadItem
              key={n.id}
              node={n}
              depth={0}
              campaignId={campaignId}
              isCreator={isCreator}
              cosigned={cosigned}
              onChanged={invalidate}
            />
          ))
        )}
      </div>
    </div>
  );
}

function ThreadItem({
  node,
  depth,
  campaignId,
  isCreator,
  cosigned,
  onChanged,
}: {
  node: Node;
  depth: number;
  campaignId: string;
  isCreator: boolean;
  cosigned: Set<string>;
  onChanged: () => void;
}) {
  const { isAuthenticated } = useAuth();
  const cosignFn = useServerFn(toggleCosign);
  const pinFn = useServerFn(togglePinComment);
  const replyFn = useServerFn(postSupporterMessage);

  const isMobile = useIsMobile();
  const [collapsed, setCollapsed] = useState(false);
  const [showAllReplies, setShowAllReplies] = useState(false);
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);

  // Section 7: on narrow screens only the first two replies render until expanded.
  const hiddenReplies =
    isMobile && !showAllReplies ? Math.max(0, node.children.length - MOBILE_VISIBLE_REPLIES) : 0;
  const visibleChildren = hiddenReplies > 0 ? node.children.slice(0, MOBILE_VISIBLE_REPLIES) : node.children;


  const isUpdate = node.kind === "creator_update";
  const isDonor = node.kind === "donor_message";
  const hasCosigned = cosigned.has(node.id);

  const doCosign = async () => {
    if (!isAuthenticated) {
      toast.error("Sign in to cosign a message");
      return;
    }
    setBusy(true);
    try {
      await cosignFn({ data: { comment_id: node.id } });
      onChanged();
    } catch (err: any) {
      toast.error(err.message || "Could not cosign");
    } finally {
      setBusy(false);
    }
  };

  const doPin = async () => {
    setBusy(true);
    try {
      await pinFn({ data: { comment_id: node.id, pinned: !node.is_pinned } });
      toast.success(node.is_pinned ? "Unpinned" : "Pinned to top");
      onChanged();
    } catch (err: any) {
      toast.error(err.message || "Could not pin");
    } finally {
      setBusy(false);
    }
  };

  const submitReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reply.trim()) return;
    setBusy(true);
    try {
      const res = await replyFn({
        data: { campaign_id: campaignId, body: reply.trim(), parent_comment_id: node.id },
      });
      setReply("");
      setReplying(false);
      toast.success(res.pending ? "Reply held for review." : "Reply posted");
      onChanged();
    } catch (err: any) {
      toast.error(err.message || "Could not reply");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={depth > 0 ? "ml-4 border-l-2 border-gold/40 pl-4 sm:ml-6" : ""}>
      <div
        className={`rounded-xl border p-4 ${
          node.verified_viral_at
            ? "border-l-4 border-primary/60 bg-primary/10"
            : node.is_pinned
              ? "border-l-4 border-gold/50 bg-gold/5"
              : isUpdate
                ? "border-primary/40 bg-primary/5"
                : "bg-card"
        }`}

      >
        <div className="flex items-start gap-3">
          {isAuthenticated ? (
            <button
              type="button"
              onClick={doCosign}
              disabled={busy}
              aria-label={hasCosigned ? "Remove cosign" : "Cosign this message"}
              className={`flex w-10 shrink-0 flex-col items-center rounded-lg px-1 py-1 transition-colors ${
                hasCosigned ? "bg-gold/15 text-gold" : "text-muted-foreground hover:text-gold"
              }`}
            >
              <Check className={`h-5 w-5 ${hasCosigned ? "stroke-[3]" : ""}`} />
              <span className="text-xs font-semibold">{node.cosign_count}</span>
            </button>
          ) : (
            <div
              className="flex w-10 shrink-0 flex-col items-center px-1 py-1 text-muted-foreground"
              title="Sign in to participate"
            >
              <Check className="h-5 w-5" />
              <span className="text-xs font-semibold">{node.cosign_count}</span>
            </div>
          )}


          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
              {isUpdate ? `Update from ${node.author_name}` : node.author_name}
              {node.verified_viral_at && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">
                  <Flame className="h-3 w-3" /> Viral
                </span>
              )}
              {node.author_is_viral_voice && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                  <Flame className="h-3 w-3" /> Viral Voice
                </span>
              )}
              {node.is_pinned && (
                <span className="inline-flex items-center gap-1 rounded-full bg-gold/10 px-2 py-0.5 text-xs font-medium text-gold">
                  <Pin className="h-3 w-3" /> Pinned by Creator
                </span>
              )}
              {isDonor && (
                <span className="rounded-full bg-gold/10 px-2 py-0.5 text-xs font-medium text-gold">
                  cosigned
                </span>
              )}
            </p>
            {!collapsed && (
              <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{node.body}</p>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground/70">
              <span>{new Date(node.created_at).toLocaleString()}</span>
              {/* CASH REWARDS ARE DISABLED PENDING LEGAL REVIEW OF CHARITABLE SOLICITATION AND
                  CONTEST LAW COMPLIANCE. DO NOT ENABLE cash_rewards_enabled WITHOUT SIGN-OFF. */}
              <button
                type="button"
                disabled
                title="Coming soon"
                aria-disabled="true"
                className="inline-flex cursor-not-allowed items-center gap-1 opacity-50"
              >
                <Coins className="h-3 w-3" /> Tip this comment
              </button>
              {isAuthenticated && depth < MAX_DEPTH && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 hover:text-foreground"
                  onClick={() => setReplying((v) => !v)}
                >
                  <Reply className="h-3 w-3" /> Reply
                </button>
              )}

              {isCreator && (
                <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={doPin}>
                  <Pin className="h-3 w-3" /> {node.is_pinned ? "Unpin" : "Pin"}
                </button>
              )}
              {node.children.length > 0 && (
                <button
                  type="button"
                  className="hover:text-foreground"
                  onClick={() => setCollapsed((v) => !v)}
                >
                  {collapsed ? `Show ${node.children.length} repl${node.children.length === 1 ? "y" : "ies"}` : "Collapse"}
                </button>
              )}
            </div>

            {replying && (
              <form onSubmit={submitReply} className="mt-3">
                <Textarea
                  rows={2}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  maxLength={1000}
                  placeholder="Write a reply..."
                />
                <div className="mt-2 flex justify-end gap-2">
                  <Button type="button" size="sm" variant="ghost" onClick={() => setReplying(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={busy || !reply.trim()}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Reply"}
                  </Button>
                </div>
              </form>
            )}
          </div>

          <ReportCommentButton commentId={node.id} />
        </div>
      </div>

      {!collapsed && node.children.length > 0 && (
        <div className="mt-2 space-y-2">
          {visibleChildren.map((child) => (
            <ThreadItem
              key={child.id}
              node={child}
              depth={depth + 1}
              campaignId={campaignId}
              isCreator={isCreator}
              cosigned={cosigned}
              onChanged={onChanged}
            />
          ))}
          {hiddenReplies > 0 && (
            <button
              type="button"
              onClick={() => setShowAllReplies(true)}
              className="ml-4 text-xs font-medium text-primary hover:underline sm:ml-6"
            >
              Show more replies ({hiddenReplies})
            </button>
          )}
        </div>
      )}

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
