import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getMyCampaign, updateCampaign } from "@/lib/campaigns.functions";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Plus, Save, Upload, X } from "lucide-react";
import { BadgeSelect, type BadgeChoice } from "@/components/badge-select";
import { PRESET_CATEGORIES, parseCampaignLinks } from "@/lib/campaign-content";


export const Route = createFileRoute("/edit-campaign/$campaignId")({
  head: () => ({
    meta: [
      { title: "Edit Campaign — Cosign" },
      { name: "description", content: "Edit your fundraiser on Cosign." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: EditCampaignPage,
});

const CATEGORIES = PRESET_CATEGORIES;
const MAX_GALLERY = 10;
const MAX_TAGLINE = 120;


function EditCampaignPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { campaignId } = Route.useParams();
  const fetchMyCampaign = useServerFn(getMyCampaign);
  const updateCampaignFn = useServerFn(updateCampaign);

  const { data, isLoading } = useQuery({
    queryKey: ["my-campaign", campaignId],
    queryFn: () => fetchMyCampaign({ data: { id: campaignId } }),
    enabled: !!user && !!campaignId,
  });

  const [title, setTitle] = useState("");
  const [tagline, setTagline] = useState("");
  const [description, setDescription] = useState("");
  const [goalAmount, setGoalAmount] = useState("");
  const [category, setCategory] = useState("");
  const [links, setLinks] = useState<{ label: string; url: string }[]>([]);
  const [photo, setPhoto] = useState("");
  const [gallery, setGallery] = useState<string[]>([]);
  const [videoUrl, setVideoUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [badgeChoice, setBadgeChoice] = useState<BadgeChoice>("none");

  useEffect(() => {
    const c = data?.campaign;
    if (!c) return;
    setTitle(c.title);
    setTagline(c.tagline ?? "");
    setDescription(c.description);
    setGoalAmount(String(c.goal_amount));
    setCategory(c.category);
    setLinks(parseCampaignLinks(c.links));
    setPhoto(c.photo ?? "");
    const g = Array.isArray(c.gallery) ? (c.gallery as string[]) : [];
    setGallery(g);
    setVideoUrl(c.video_url ?? "");
    setBadgeChoice(c.is_poc_verified ? "poc" : (c as any).community_campaign ? "community" : "none");
  }, [data]);


  const uploadFile = async (file: File): Promise<string> => {
    if (!user) throw new Error("Not signed in");
    if (file.size > 5 * 1024 * 1024) throw new Error("Image must be under 5MB");
    const ext = file.name.split(".").pop() || "jpg";
    const path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from("campaign-photos")
      .upload(path, file, { contentType: file.type, upsert: false });
    if (upErr) throw upErr;
    const { data: signed, error: signErr } = await supabase.storage
      .from("campaign-photos")
      .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
    if (signErr) throw signErr;
    return signed.signedUrl;
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadFile(file);
      setPhoto(url);
      toast.success("Cover photo uploaded");
    } catch (err: any) {
      toast.error(err.message || "Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    if (gallery.length + files.length > MAX_GALLERY) {
      toast.error(`Gallery limited to ${MAX_GALLERY} photos`);
      return;
    }
    setUploading(true);
    try {
      const urls = await Promise.all(files.map(uploadFile));
      setGallery((g) => [...g, ...urls]);
      toast.success(`${urls.length} photo${urls.length > 1 ? "s" : ""} added`);
    } catch (err: any) {
      toast.error(err.message || "Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const removeGalleryItem = (idx: number) => {
    setGallery((g) => g.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!category) {
      toast.error("Please select a category");
      return;
    }
    const cleanLinks = links
      .map((l) => ({ label: l.label.trim(), url: l.url.trim() }))
      .filter((l) => l.url.length > 0)
      .map((l) => ({ label: l.label || l.url, url: l.url }));
    if (cleanLinks.some((l) => !/^https?:\/\//i.test(l.url))) {
      toast.error("Additional links must start with http:// or https://");
      return;
    }
    setSaving(true);
    try {
      await updateCampaignFn({
        data: {
          id: campaignId,
          title,
          tagline: tagline.trim() || null,
          description,
          goal_amount: Number(goalAmount),
          category,
          photo: photo || null,
          gallery,
          links: cleanLinks,
          video_url: videoUrl || null,
          poc_verified: badgeChoice === "poc",
          community_campaign: badgeChoice === "community",
        },
      });

      toast.success("Campaign updated");
      queryClient.invalidateQueries({ queryKey: ["my-campaigns"] });
      queryClient.invalidateQueries({ queryKey: ["my-campaign", campaignId] });
      queryClient.invalidateQueries({ queryKey: ["campaign", campaignId] });
      queryClient.invalidateQueries({ queryKey: ["campaigns"] });
      navigate({ to: "/dashboard" });
    } catch (err: any) {
      toast.error(err.message || "Failed to update campaign");
    } finally {
      setSaving(false);
    }
  };

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-foreground">Sign in required</h1>
          <Link to="/auth">
            <Button className="mt-4">Sign In</Button>
          </Link>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-2xl">
        <Link to="/dashboard" className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back to dashboard
        </Link>

        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground">Edit Campaign</h1>
          <p className="mt-2 text-muted-foreground">Update your story, goal, and media.</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <Label htmlFor="title">Campaign Title</Label>
            <Input id="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <Label htmlFor="tagline">Tagline</Label>
              <span className="text-xs text-muted-foreground">{tagline.length}/{MAX_TAGLINE}</span>
            </div>
            <Input
              id="tagline"
              value={tagline}
              onChange={(e) => setTagline(e.target.value.slice(0, MAX_TAGLINE))}
              placeholder="A short, catchy phrase that sums up your campaign"
              maxLength={MAX_TAGLINE}
            />
            <p className="mt-1.5 text-xs text-muted-foreground">
              This appears right under your campaign title wherever it's shown
            </p>
          </div>

          <div>
            <Label htmlFor="category">Category</Label>
            <Select value={category} onValueChange={setCategory} required>
              <SelectTrigger><SelectValue placeholder="Select a category" /></SelectTrigger>
              <SelectContent>
                {(CATEGORIES.includes(category) || !category
                  ? CATEGORIES
                  : [category, ...CATEGORIES]
                ).map((cat: string) => <SelectItem key={cat} value={cat}>{cat}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label htmlFor="description">Description</Label>
            <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} rows={6} required />
            <p className="mt-1.5 text-xs text-muted-foreground">
              Tip: paste a link, or use [link text](url) to customize it
            </p>
          </div>



          <div>
            <Label htmlFor="goal">Funding Goal ($)</Label>
            <Input id="goal" type="number" min="100" value={goalAmount} onChange={(e) => setGoalAmount(e.target.value)} required />
          </div>

          <div className="space-y-2">
            <Label>Cover Photo</Label>
            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-accent">
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                Upload cover
                <input type="file" accept="image/*" className="hidden" onChange={handleCoverUpload} disabled={uploading} />
              </label>
              <span className="text-xs text-muted-foreground">or paste a URL below</span>
            </div>
            <Input type="url" value={photo} onChange={(e) => setPhoto(e.target.value)} placeholder="https://…" />
            {photo && <img src={photo} alt="Cover preview" className="mt-2 block h-auto w-full rounded-md bg-muted object-contain object-center" />}
          </div>

          <div className="space-y-2">
            <Label>Photo Gallery ({gallery.length}/{MAX_GALLERY})</Label>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-accent">
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              Add photos
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handleGalleryUpload}
                disabled={uploading || gallery.length >= MAX_GALLERY}
              />
            </label>
            {gallery.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-4">
                {gallery.map((url, idx) => (
                  <div key={idx} className="group relative aspect-square overflow-hidden rounded-md border bg-muted">
                    <img src={url} alt={`Gallery ${idx + 1}`} className="h-full w-full object-contain" />

                    <button
                      type="button"
                      onClick={() => removeGalleryItem(idx)}
                      className="absolute right-1 top-1 rounded-full bg-background/90 p-1 opacity-0 shadow transition group-hover:opacity-100"
                      aria-label="Remove photo"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="video">Video URL (YouTube or Vimeo, optional)</Label>
            <Input
              id="video"
              type="url"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://youtube.com/watch?v=…"
            />
          </div>

          <BadgeSelect
            value={badgeChoice}
            onChange={setBadgeChoice}
            locked={(data?.campaign as any)?.moderation_status === "badge_removed"}
          />

          <div className="space-y-3">
            <Label>Additional Links (optional)</Label>

            {links.length > 0 && (
              <div className="space-y-3">
                {links.map((link, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <Input
                      value={link.label}
                      onChange={(e) =>
                        setLinks((prev) => prev.map((l, li) => (li === i ? { ...l, label: e.target.value } : l)))
                      }
                      placeholder="Label (e.g., Our website)"
                      maxLength={60}
                      aria-label={`Link ${i + 1} label`}
                      className="flex-1"
                    />
                    <Input
                      type="url"
                      value={link.url}
                      onChange={(e) =>
                        setLinks((prev) => prev.map((l, li) => (li === i ? { ...l, url: e.target.value } : l)))
                      }
                      placeholder="https://example.com"
                      aria-label={`Link ${i + 1} URL`}
                      className="flex-1"
                    />
                    <button
                      type="button"
                      aria-label="Remove link"
                      onClick={() => setLinks((prev) => prev.filter((_, li) => li !== i))}
                      className="mt-2 text-muted-foreground hover:text-destructive"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1"
              onClick={() => setLinks((prev) => [...prev, { label: "", url: "" }])}
              disabled={links.length >= 10}
            >
              <Plus className="h-4 w-4" /> Add another link
            </Button>
          </div>


          <Button type="submit" className="w-full gap-2" disabled={saving || uploading}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving..." : "Save Changes"}
          </Button>
        </form>
      </div>
    </div>
  );
}
