import { createFileRoute, Link } from "@tanstack/react-router";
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
import { createCampaign } from "@/lib/campaigns.functions";
import { generateDonationLabels, moderateImageUrl } from "@/lib/moderation.functions";
import { supabase } from "@/integrations/supabase/client";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Loader2, PlusCircle, Upload, Sparkles, X } from "lucide-react";


export const Route = createFileRoute("/create-campaign")({
  head: () => ({
    meta: [
      { title: "Create Campaign — Cosign" },
      { name: "description", content: "Launch your fundraiser on Cosign." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: CreateCampaignPage,
});

const CATEGORIES = ["Business", "Community", "Creative", "Education", "Health", "Emergency"];

function CreateCampaignPage() {
  const { user } = useAuth();
  const createCampaignFn = useServerFn(createCampaign);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [goalAmount, setGoalAmount] = useState("");
  const [category, setCategory] = useState("");
  const [photo, setPhoto] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const generateLabelsFn = useServerFn(generateDonationLabels);
  const moderateImageFn = useServerFn(moderateImageUrl);

  const [labels, setLabels] = useState<string[]>([]);
  const [generating, setGenerating] = useState(false);

  const handleGenerateLabels = async () => {
    if (title.trim().length < 1 || description.trim().length < 10 || !category) {
      toast.error("Add a title, category, and description first");
      return;
    }
    setGenerating(true);
    try {
      const res = await generateLabelsFn({
        data: { title: title.trim(), description: description.trim(), category },
      });
      if (!res.labels.length) {
        toast.error("Couldn't generate labels — try again");
        return;
      }
      setLabels(res.labels);
      toast.success("Labels generated — edit or reorder as you like");
    } catch (err: any) {
      toast.error(err.message || "Label generation failed");
    } finally {
      setGenerating(false);
    }
  };


  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!user) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image must be under 5MB");
      return;
    }
    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const path = `${user.id}/${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from("campaign-photos")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (upErr) throw upErr;
      const { data, error: signErr } = await supabase.storage
        .from("campaign-photos")
        .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
      if (signErr) throw signErr;

      const check = await moderateImageFn({ data: { image_url: data.signedUrl } });
      if (check.decision === "rejected") {
        await supabase.storage.from("campaign-photos").remove([path]);
        toast.error("That image can't be used — it appears to break our content rules.");
        return;
      }
      setPhoto(data.signedUrl);
      toast.success(
        check.decision === "flagged"
          ? "Photo uploaded — it will be reviewed before your campaign goes live."
          : "Photo uploaded",
      );

    } catch (err: any) {
      toast.error(err.message || "Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const result = await createCampaignFn({
        data: {
          title,
          description,
          goal_amount: Number(goalAmount),
          category,
          photo: photo || undefined,
          donation_labels: labels.length ? labels : undefined,
        },
      });
      toast.success(
        result.pending
          ? "Campaign submitted — it's in review and will go live once approved."
          : "Campaign created successfully!",
      );
      setTitle("");
      setDescription("");
      setGoalAmount("");
      setCategory("");
      setPhoto("");
      setLabels([]);

    } catch (err: any) {
      toast.error(err.message || "Failed to create campaign");
    } finally {
      setLoading(false);
    }
  };

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-foreground">Sign in required</h1>
          <p className="mt-2 text-muted-foreground">You need to sign in to create a campaign.</p>
          <Link to="/auth">
            <Button className="mt-4">Sign In</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-2xl">
        <Link to="/browse" className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>

        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground">Start a Campaign</h1>
          <p className="mt-2 text-muted-foreground">Tell your story and set your funding goal.</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <Label htmlFor="title">Campaign Title</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Help us open a community cafe"
              maxLength={120}
              required
            />
          </div>

          <div>
            <Label htmlFor="category">Category</Label>
            <Select value={category} onValueChange={setCategory} required>
              <SelectTrigger>
                <SelectValue placeholder="Select a category" />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((cat) => (
                  <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Tell your community why this matters..."
              rows={6}
              required
            />
          </div>

          <div>
            <Label htmlFor="goal">Funding Goal ($)</Label>
            <Input
              id="goal"
              type="number"
              min="100"
              value={goalAmount}
              onChange={(e) => setGoalAmount(e.target.value)}
              placeholder="5000"
              required
            />
          </div>

          <div className="space-y-2">
            <Label>Campaign Photo (optional)</Label>
            <div className="flex items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm hover:bg-accent">
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {uploading ? "Uploading..." : "Upload image"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handlePhotoUpload}
                  disabled={uploading}
                />
              </label>
              <span className="text-xs text-muted-foreground">or paste a URL below</span>
            </div>
            <Input
              id="photo"
              type="url"
              value={photo}
              onChange={(e) => setPhoto(e.target.value)}
              placeholder="https://example.com/photo.jpg"
            />
            {photo && (
              <img src={photo} alt="Campaign preview" className="mt-2 h-32 w-full rounded-md object-cover" />
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-dashed bg-secondary/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Label>Donation button labels</Label>
                <p className="text-xs text-muted-foreground">
                  AI writes 5 options tuned to your story. The first one is used on your page — edit or reorder freely.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="gap-1"
                onClick={handleGenerateLabels}
                disabled={generating}
              >
                {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {labels.length ? "Regenerate" : "Generate"}
              </Button>
            </div>
            {labels.length > 0 && (
              <div className="space-y-2 pt-1">
                {labels.map((l, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="w-14 shrink-0 text-xs text-muted-foreground">
                      {i === 0 ? "Primary" : `Alt ${i}`}
                    </span>
                    <Input
                      value={l}
                      maxLength={60}
                      onChange={(e) =>
                        setLabels((prev) => prev.map((p, pi) => (pi === i ? e.target.value : p)))
                      }
                    />
                    {i > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setLabels((prev) => {
                            const next = [...prev];
                            const [picked] = next.splice(i, 1);
                            next.unshift(picked);
                            return next;
                          })
                        }
                      >
                        Use
                      </Button>
                    )}
                    <button
                      type="button"
                      aria-label="Remove label"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => setLabels((prev) => prev.filter((_, pi) => pi !== i))}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <Button type="submit" className="w-full gap-2" disabled={loading}>

            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlusCircle className="h-4 w-4" />}
            {loading ? "Creating..." : "Launch Campaign"}
          </Button>
        </form>
      </div>
    </div>
  );
}
