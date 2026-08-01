import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getTeamInvite, joinTeam } from "@/lib/growth.functions";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Loader2, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/join-team/$inviteCode")({
  head: () => ({
    meta: [
      { title: "Join a fundraising team — Cosign" },
      { name: "description", content: "Raise alongside a Cosign campaign with your own page, personal goal, and referral link." },
      { property: "og:title", content: "Join a fundraising team on Cosign" },
      { property: "og:description", content: "Raise alongside a campaign with your own page and personal goal." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: JoinTeamPage,
});

function JoinTeamPage() {
  const { inviteCode } = Route.useParams();
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const fetchInvite = useServerFn(getTeamInvite);
  const join = useServerFn(joinTeam);

  const { data, isLoading } = useQuery({
    queryKey: ["team-invite", inviteCode],
    queryFn: () => fetchInvite({ data: { code: inviteCode } }),
  });

  const [goal, setGoal] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const campaign = data?.campaign;
  if (!campaign) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4 text-center">
        <div>
          <h1 className="text-2xl font-bold text-foreground">This invite isn't active</h1>
          <p className="mt-2 text-muted-foreground">The team link may have expired or team mode was turned off.</p>
          <Link to="/browse" className="mt-4 inline-block text-primary hover:underline">Browse campaigns</Link>
        </div>
      </div>
    );
  }

  const submit = async () => {
    setSaving(true);
    try {
      const res = await join({
        data: {
          code: inviteCode,
          personal_message: message.trim() || undefined,
          personal_goal: goal ? Number(goal) : undefined,
        },
      });
      toast.success("You're on the team");
      navigate({ to: "/team/$memberId", params: { memberId: res.member_id } });
    } catch (e) {
      toast.error((e as Error).message || "Could not join the team");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen px-4 py-12">
      <div className="mx-auto max-w-xl">
        <h1 className="flex items-center gap-2 text-3xl font-bold text-foreground">
          <Users className="h-6 w-6 text-primary" /> Join the team
        </h1>
        <p className="mt-2 text-muted-foreground">
          You'll raise alongside <strong className="text-foreground">{campaign.title}</strong> with your own page, goal, and referral link.
        </p>

        {campaign.photo && (
          <div className="mt-5 w-full overflow-hidden rounded-2xl bg-muted">
            <img src={campaign.photo} alt={campaign.title} className="block h-auto w-full object-contain" />
          </div>
        )}

        {isAuthenticated ? (
          <div className="mt-6 space-y-4 rounded-2xl border bg-card p-5">
            <div>
              <Label htmlFor="goal">Your personal goal (optional)</Label>
              <Input id="goal" type="number" min="1" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="500" />
            </div>
            <div>
              <Label htmlFor="msg">Why you're raising (optional)</Label>
              <Textarea id="msg" rows={4} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
            </div>
            <Button onClick={submit} disabled={saving} className="w-full gap-2">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Join the team
            </Button>
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border bg-card p-5">
            <p className="text-sm text-muted-foreground">
              <Link to="/auth" className="font-medium text-primary hover:underline">Sign in</Link> to join this team and get your own fundraising page.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
