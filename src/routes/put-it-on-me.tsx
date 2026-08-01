import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getPlatformSettings, getPublicGrants, getTopNominators } from "@/lib/putitonme.functions";
import { isAdmin } from "@/lib/admin.functions";
import { useAuth } from "@/hooks/use-auth";
import { Loader2 } from "lucide-react";

export const Route = createFileRoute("/put-it-on-me")({
  head: () => ({
    meta: [
      { title: "Put It On Me — Cosign Community Fund" },
      { name: "description", content: "Community-funded grants for the campaigns that need it most. Contribute or nominate a campaign." },
      { property: "og:title", content: "Put It On Me — Cosign Community Fund" },
      { property: "og:description", content: "Community-funded grants for the campaigns that need it most." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://cosign.me/put-it-on-me" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Put It On Me — Cosign Community Fund" },
      { name: "twitter:description", content: "Community-funded grants for the campaigns that need it most." },
    ],
    links: [{ rel: "canonical", href: "https://cosign.me/put-it-on-me" }],
  }),
  component: PutItOnMePage,
  notFoundComponent: () => (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-foreground">Not found</h1>
        <Link to="/" className="mt-4 inline-block text-primary hover:underline">Home</Link>
      </div>
    </div>
  ),
});

function PutItOnMePage() {
  const { isAuthenticated } = useAuth();
  const fetchSettings = useServerFn(getPlatformSettings);
  const fetchGrants = useServerFn(getPublicGrants);
  const fetchTop = useServerFn(getTopNominators);
  const checkAdmin = useServerFn(isAdmin);

  const { data: settings, isLoading: sLoading } = useQuery({ queryKey: ["platform-settings"], queryFn: () => fetchSettings() });
  const { data: adminData } = useQuery({ queryKey: ["is-admin"], queryFn: () => checkAdmin(), enabled: isAuthenticated });
  const { data: grantsData } = useQuery({ queryKey: ["public-grants"], queryFn: () => fetchGrants() });
  const { data: topData } = useQuery({ queryKey: ["top-nominators"], queryFn: () => fetchTop() });

  if (sLoading) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;

  const enabled = settings?.settings?.put_it_on_me_page_enabled;
  const admin = adminData?.isAdmin;
  if (!enabled && !admin) throw notFound();

  return (
    <div className="min-h-screen px-4 py-12 sm:px-6">
      <div className="mx-auto max-w-4xl">
        <h1 className="text-4xl font-bold text-foreground">Put It On Me</h1>
        <p className="mt-3 text-muted-foreground">
          Every platform tip contributes to a shared community fund. Nominated campaigns receive direct grants — no strings.
        </p>

        <div className="mt-8 rounded-2xl border bg-card p-6">
          <p className="text-sm text-muted-foreground">Current fund balance</p>
          <p className="mt-2 text-5xl font-bold text-primary">${Number(settings?.settings?.fund_balance ?? 0).toLocaleString()}</p>
        </div>

        <div className="mt-8">
          <h2 className="text-xl font-semibold text-foreground">Top Nominators</h2>
          <ul className="mt-3 divide-y rounded-2xl border bg-card">
            {(topData?.top ?? []).length === 0 && (
              <li className="p-4 text-sm text-muted-foreground">No nominators yet.</li>
            )}
            {(topData?.top ?? []).map((n: any) => (
              <li key={n.user_id} className="flex items-center justify-between p-4 text-sm">
                <span className="font-medium">{n.name}</span>
                <span className="text-primary">${Number(n.volume).toLocaleString()} driven</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-8">
          <h2 className="text-xl font-semibold text-foreground">Past Grants</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {(grantsData?.grants ?? []).length === 0 && (
              <p className="text-sm text-muted-foreground">No grants awarded yet.</p>
            )}
            {(grantsData?.grants ?? []).map((g: any) => (
              <div key={g.id} className="rounded-2xl border bg-card p-4">
                {g.campaigns?.photo && (
                  <img src={g.campaigns.photo} alt={g.campaigns?.title} className="mb-3 block h-auto max-h-72 w-full rounded-md bg-muted object-contain object-center" />
                )}
                <p className="text-sm font-semibold">{g.campaigns?.title ?? "Campaign"}</p>
                <p className="text-primary">${Number(g.amount).toLocaleString()}</p>
                {g.statement && <p className="mt-2 text-xs italic text-muted-foreground">"{g.statement}"</p>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
