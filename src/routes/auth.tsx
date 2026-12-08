import { createFileRoute, Link } from "@tanstack/react-router";
import { useAuthActions } from "@/hooks/use-auth-actions";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Heart, Chrome, Apple } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { reason?: "inactivity" } =>
    search.reason === "inactivity" ? { reason: "inactivity" as const } : {},
  head: () => ({
    meta: [
      { title: "Sign In — Cosign" },
      { name: "description", content: "Sign in or create an account on Cosign." },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { signInWithEmail, signUpWithEmail, sendPasswordReset, signInWithGoogle, signInWithApple } = useAuthActions();
  const { user } = useAuth();
  const { reason } = Route.useSearch();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (reason === "inactivity") {
      toast.info("You were signed out due to inactivity");
    }
  }, [reason]);


  if (user) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <Card className="w-full max-w-sm">
          <CardHeader className="text-center">
            <CardTitle>You are signed in</CardTitle>
            <CardDescription>Welcome back to Cosign.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Link to="/browse">
              <Button className="w-full">Browse Campaigns</Button>
            </Link>
            <Link to="/create-campaign">
              <Button variant="outline" className="w-full">Start a Campaign</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await signInWithEmail(email, password);
      toast.success("Signed in successfully");
    } catch (err: any) {
      toast.error(err.message || "Sign in failed");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    const address = email.trim();
    if (!address) {
      toast.error("Enter your email above first, then choose Forgot password");
      return;
    }
    setLoading(true);
    try {
      await sendPasswordReset(address);
      toast.success("If that email has an account, a reset link is on its way");
    } catch (err: any) {
      toast.error(err.message || "Could not send the reset email");
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = displayName.trim();
    if (name.length < 2 || name.includes("@")) {
      toast.error("Please enter a display name (at least 2 characters, not an email address)");
      return;
    }
    setLoading(true);
    try {
      await signUpWithEmail(email, password, name);
      toast.success("Check your email to confirm your account");
    } catch (err: any) {
      toast.error(err.message || "Sign up failed");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      toast.error(err.message || "Google sign in failed");
    } finally {
      setLoading(false);
    }
  };

  const handleApple = async () => {
    setLoading(true);
    try {
      await signInWithApple();
    } catch (err: any) {
      toast.error(err.message || "Apple sign in failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
            <Heart className="h-6 w-6 fill-accent text-accent" />
          </div>
          <h1 className="mt-4 text-2xl font-bold text-foreground">Welcome to Cosign</h1>
          <p className="mt-1 text-sm text-muted-foreground">Sign in to cosign or launch campaigns.</p>
        </div>

        <div className="space-y-2">
          <Button variant="outline" className="w-full gap-2" onClick={handleGoogle} disabled={loading}>
            <Chrome className="h-4 w-4" />
            Continue with Google
          </Button>
          <Button variant="outline" className="w-full gap-2" onClick={handleApple} disabled={loading}>
            <Apple className="h-4 w-4" />
            Continue with Apple
          </Button>
        </div>

        <div className="my-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted-foreground">or use email</span>
          <div className="h-px flex-1 bg-border" />
        </div>

        <Tabs defaultValue="signin" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="signin">Sign In</TabsTrigger>
            <TabsTrigger value="signup">Sign Up</TabsTrigger>
          </TabsList>
          <TabsContent value="signin">
            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <Label htmlFor="signin-email">Email</Label>
                <Input id="signin-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="signin-password">Password</Label>
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    disabled={loading}
                    className="min-h-11 text-sm font-medium text-primary underline-offset-4 hover:underline disabled:opacity-50"
                  >
                    Forgot password?
                  </button>
                </div>
                <Input id="signin-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Signing in..." : "Sign In"}
              </Button>
            </form>
          </TabsContent>
          <TabsContent value="signup">
            <form onSubmit={handleSignUp} className="space-y-4">
              <div>
                <Label htmlFor="signup-name">Display name</Label>
                <Input id="signup-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required minLength={2} maxLength={60} placeholder="How your name appears publicly" autoComplete="nickname" />
              </div>
              <div>
                <Label htmlFor="signup-email">Email</Label>
                <Input id="signup-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
              <div>
                <Label htmlFor="signup-password">Password</Label>
                <Input id="signup-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Creating account..." : "Create Account"}
              </Button>
            </form>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
