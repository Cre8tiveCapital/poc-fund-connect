import { createFileRoute, Link } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { useMyCampaigns, useMyProfile } from "@/hooks/use-campaigns";
import { NotificationsCard } from "@/components/notifications-card";

import { useServerFn } from "@tanstack/react-start";
import { updateProfile, deleteCampaign } from "@/lib/campaigns.functions";
import { regenerateCampaignLabels } from "@/lib/moderation.functions";
import { confirmStripeOnboardingComplete } from "@/lib/stripe-connect.functions";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RippleDashboard } from "@/components/ripple-dashboard";
import { TopSharers } from "@/components/top-sharers";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { LayoutDashboard, PlusCircle, Loader2, TrendingUp, Users, DollarSign, Pencil, Trash2, Sparkles } from "lucide-react";


export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Cosign" },
      { name: "description", content: "Your Cosign creator dashboard." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: DashboardPage,
});

function DashboardPage() {
  const { user } = useAuth();
  const { data: profileData } = useMyProfile();
  const { data: campaignsData, isLoading: campaignsLoading } = useMyCampaigns();
  const updateProfileFn = useServerFn(updateProfile);
  const deleteCampaignFn = useServerFn(deleteCampaign);
  const confirmStripeFn = useServerFn(confirmStripeOnboardingComplete);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const p = new URLSearchParams(window.location.search);
    if (p.get("stripe") === "return") {
      confirmStripeFn()
        .then((r) => { if (r.emailed) toast.success("Stripe connected — you're set up for payouts"); })
        .catch(() => { /* silent */ });
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [confirmStripeFn]);

  const profile = profileData?.profile;
  const campaigns = campaignsData?.campaigns ?? [];

  const regenerateLabelsFn = useServerFn(regenerateCampaignLabels);
  const [regenId, setRegenId] = useState<string | null>(null);

  const handleRegenerateLabels = async (id: string) => {
    setRegenId(id);
    try {
      const res = await regenerateLabelsFn({ data: { campaign_id: id } });
      // No labels means generation failed: stay quiet, the campaign keeps plain amounts.
      if (!res.labels.length) return;
      toast.success("Donation labels applied to your campaign.");
      queryClient.invalidateQueries({ queryKey: ["my-campaigns"] });
      queryClient.invalidateQueries({ queryKey: ["campaign", id] });
    } catch {
      // Failures are logged on the server; the creator never sees an error here.
    } finally {
      setRegenId(null);
    }
  };

  const handleDelete = async (id: string, title: string) => {
    if (!confirm(`Delete "${title}"? This cannot be undone.`)) return;
    try {
      await deleteCampaignFn({ data: { id } });
      toast.success("Campaign deleted");
      queryClient.invalidateQueries({ queryKey: ["my-campaigns"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to delete campaign");
    }
  };


  const [name, setName] = useState(profile?.name ?? "");
  const [bio, setBio] = useState(profile?.bio ?? "");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (profile) {
      setName(profile.name ?? "");
      setBio(profile.bio ?? "");
    }
  }, [profile?.id]);

  const totalRaised = campaigns.reduce((sum, c) => sum + Number(c.amount_raised), 0);
  const totalDonors = campaigns.reduce((sum, c) => sum + (c.donor_count ?? 0), 0);

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      await updateProfileFn({ data: { name, bio } });
      toast.success("Profile updated");
    } catch (err: any) {
      toast.error(err.message || "Failed to update profile");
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

  return (
    <div className="min-h-screen px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8 flex items-center gap-3">
          <LayoutDashboard className="h-6 w-6 text-primary" />
          <h1 className="text-3xl font-bold text-foreground">Dashboard</h1>
        </div>

        <NotificationsCard />


        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-2">
                <DollarSign className="h-5 w-5 text-primary" />
                <span className="text-sm text-muted-foreground">Total Raised</span>
              </div>
              <p className="mt-2 text-2xl font-bold text-foreground">${totalRaised.toLocaleString()}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-primary" />
                <span className="text-sm text-muted-foreground">Total Donors</span>
              </div>
              <p className="mt-2 text-2xl font-bold text-foreground">{totalDonors}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-primary" />
                <span className="text-sm text-muted-foreground">Campaigns</span>
              </div>
              <p className="mt-2 text-2xl font-bold text-foreground">{campaigns.length}</p>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="campaigns" className="mt-8">
          <TabsList>
            <TabsTrigger value="campaigns">My Campaigns</TabsTrigger>
            <TabsTrigger value="ripple">Ripple Earnings</TabsTrigger>
            <TabsTrigger value="profile">Profile</TabsTrigger>
          </TabsList>

          <TabsContent value="ripple" className="mt-6">
            <RippleDashboard />
          </TabsContent>

          <TabsContent value="campaigns" className="mt-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-foreground">Your Campaigns</h2>
              <Link to="/create-campaign">
                <Button size="sm" className="gap-1"><PlusCircle className="h-4 w-4" /> New</Button>
              </Link>
            </div>

            {campaignsLoading ? (
              <div className="mt-6 flex justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            ) : campaigns.length === 0 ? (
              <div className="mt-6 rounded-2xl border border-dashed py-16 text-center">
                <p className="text-muted-foreground">You haven't created any campaigns yet.</p>
                <Link to="/create-campaign">
                  <Button className="mt-4 gap-1"><PlusCircle className="h-4 w-4" /> Create your first campaign</Button>
                </Link>
              </div>
            ) : (
              <div className="mt-6 space-y-4">
                {campaigns.map((campaign) => {
                  const percent = Math.min(Math.round((Number(campaign.amount_raised) / Number(campaign.goal_amount)) * 100), 100);
                  return (
                    <Card key={campaign.id}>
                      <CardContent className="p-5">
                        <div className="flex items-start justify-between">
                          <div>
                            <h3 className="font-semibold text-card-foreground">{campaign.title}</h3>
                            <p className="text-sm text-muted-foreground">{campaign.category}</p>
                          </div>
                          <Badge variant={campaign.status === "active" ? "default" : "secondary"}>{campaign.status}</Badge>
                        </div>
                        <div className="mt-4">
                          <Progress value={percent} className="h-2" />
                          <div className="mt-2 flex items-center justify-between text-sm">
                            <span className="font-medium text-primary">${Number(campaign.amount_raised).toLocaleString()} raised</span>
                            <span className="text-muted-foreground">{percent}% of ${Number(campaign.goal_amount).toLocaleString()}</span>
                          </div>
                        </div>
                        <div className="mt-4 flex flex-wrap gap-2">
                          <Link to="/campaigns/$campaignId" params={{ campaignId: campaign.id }}>
                            <Button variant="outline" size="sm">View</Button>
                          </Link>
                          <Link to="/edit-campaign/$campaignId" params={{ campaignId: campaign.id }}>
                            <Button variant="outline" size="sm" className="gap-1">
                              <Pencil className="h-3 w-3" /> Edit
                            </Button>
                          </Link>
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1"
                            disabled={regenId === campaign.id}
                            onClick={() => handleRegenerateLabels(campaign.id)}
                          >
                            {regenId === campaign.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Sparkles className="h-3 w-3" />
                            )}
                            Regenerate Labels
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="gap-1 text-destructive hover:text-destructive"
                            onClick={() => handleDelete(campaign.id, campaign.title)}
                          >
                            <Trash2 className="h-3 w-3" /> Delete
                          </Button>
                        </div>
                        <TopSharers campaignId={campaign.id} />
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="profile" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle>Profile</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label htmlFor="profile-name">Display Name</Label>
                  <Input id="profile-name" value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div>
                  <Label htmlFor="profile-bio">Bio</Label>
                  <Textarea id="profile-bio" value={bio} onChange={(e) => setBio(e.target.value)} rows={4} />
                </div>
                <Button onClick={handleSaveProfile} disabled={saving}>
                  {saving ? "Saving..." : "Save Profile"}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
