import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getCampaignUpdates,
  postCampaignUpdate,
  getMyUpdateCosigns,
  toggleUpdateCosign,
} from "@/lib/growth.functions";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Megaphone, Loader2, Heart } from "lucide-react";
import { toast } from "sonner";

export function CampaignUpdates({ campaignId, isCreator }: { campaignId: string; isCreator: boolean }) {
  const fetchUpdates = useServerFn(getCampaignUpdates);
  const postUpdate = useServerFn(postCampaignUpdate);
  const fetchMyLikes = useServerFn(getMyUpdateCosigns);
  const toggleLike = useServerFn(toggleUpdateCosign);
  const { isAuthenticated } = useAuth();
  const qc = useQueryClient();

  const { data } = useQuery({
    queryKey: ["campaign-updates", campaignId],
    queryFn: () => fetchUpdates({ data: { campaign_id: campaignId } }),
  });

  const { data: mine } = useQuery({
    queryKey: ["update-cosigns", campaignId],
    queryFn: () => fetchMyLikes({ data: { campaign_id: campaignId } }),
    enabled: isAuthenticated,
  });
  const liked = new Set(mine?.cosigned ?? []);

  const like = async (id: string) => {
    if (!isAuthenticated) {
      toast.error("Sign in to cosign this update");
      return;
    }
    try {
      await toggleLike({ data: { update_id: id } });
      qc.invalidateQueries({ queryKey: ["update-cosigns", campaignId] });
      qc.invalidateQueries({ queryKey: ["campaign-updates", campaignId] });
    } catch (e) {
      toast.error((e as Error).message || "Could not update your cosign");
    }
  };

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [open, setOpen] = useState(false);


  const mutation = useMutation({
    mutationFn: () =>
      postUpdate({
        data: {
          campaign_id: campaignId,
          title: title.trim() || undefined,
          body: body.trim(),
          image_url: imageUrl.trim() || undefined,
        },
      }),
    onSuccess: () => {
      toast.success("Update posted — your cosigners have been emailed");
      setTitle("");
      setBody("");
      setImageUrl("");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["campaign-updates", campaignId] });
    },
    onError: (e: Error) => toast.error(e.message || "Could not post update"),
  });

  const updates = data?.updates ?? [];
  if (!isCreator && updates.length === 0) return null;

  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex min-w-0 items-center gap-2 text-base font-semibold text-foreground sm:text-lg">
          <Megaphone className="h-4 w-4 text-primary" /> Campaign updates
        </h2>
        {isCreator && (
          <Button size="sm" variant="outline" onClick={() => setOpen((v) => !v)}>
            {open ? "Cancel" : "Post update"}
          </Button>
        )}
      </div>

      {isCreator && open && (
        <div className="mt-4 space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
          <div>
            <Label htmlFor="update-title">Title (optional)</Label>
            <Input id="update-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
          </div>
          <div>
            <Label htmlFor="update-body">Update</Label>
            <Textarea
              id="update-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={5}
              maxLength={4000}
              placeholder="Share progress, thank supporters, or explain what's next."
            />
          </div>
          <div>
            <Label htmlFor="update-image">Image URL (optional)</Label>
            <Input id="update-image" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…" />
          </div>
          <Button
            onClick={() => mutation.mutate()}
            disabled={mutation.isPending || body.trim().length < 2}
            className="min-h-11 w-full gap-2 sm:w-auto"
          >
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Post update &amp; notify cosigners
          </Button>
        </div>
      )}

      <div className="mt-4 space-y-4">
        {updates.map((u) => (
          <article key={u.id} className="rounded-2xl border bg-card p-4 sm:p-5">
            <p className="text-xs text-muted-foreground">
              {new Date(u.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
            </p>
            {u.title && <h3 className="mt-1 text-base font-semibold text-card-foreground">{u.title}</h3>}
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{u.body}</p>
            {u.image_url && (
              <div className="mt-3 w-full overflow-hidden rounded-xl bg-muted">
                <img src={u.image_url} alt="" className="block h-auto w-full object-contain" loading="lazy" />
              </div>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="mt-3 h-9 gap-1.5 px-2 text-xs"
              onClick={() => like(u.id)}
            >
              <Heart className={`h-4 w-4 ${liked.has(u.id) ? "fill-primary text-primary" : ""}`} />
              {u.cosign_count ?? 0}
            </Button>
          </article>

        ))}
      </div>
    </section>
  );
}
