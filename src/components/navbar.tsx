import { Link } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { useAuthActions } from "@/hooks/use-auth-actions";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Menu, X, PlusCircle, LayoutDashboard, LogOut, ShieldCheck, User } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { isAdmin } from "@/lib/admin.functions";
import { useState } from "react";
import { CrownLogo } from "@/components/crown-logo";

export function Navbar() {
  const { user } = useAuth();
  const { signOut } = useAuthActions();
  const [mobileOpen, setMobileOpen] = useState(false);
  // Only decides whether the link is shown; the admin page checks access itself.
  const checkAdmin = useServerFn(isAdmin);
  const { data: adminData } = useQuery({
    queryKey: ["is-admin", user?.id ?? null],
    queryFn: () => checkAdmin(),
    enabled: !!user,
    staleTime: 5 * 60_000,
  });
  const showAdmin = !!user && !!adminData?.isAdmin;

  return (
    <nav className="sticky top-0 z-50 w-full border-b border-border/60 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2 text-xl font-semibold tracking-tight text-foreground">
          <span className="text-primary"><CrownLogo className="h-10 w-10" /></span>
          <span>Cosign</span>
        </Link>

        <div className="hidden items-center gap-6 md:flex">
          <Link to="/browse" className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
            Browse
          </Link>
          <Link to="/spotlight" className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
            Spotlight
          </Link>

          {user && (
            <Link to="/create-campaign" className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
              Start a Campaign
            </Link>
          )}
        </div>

        <div className="hidden items-center gap-3 md:flex">
          {user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-2">
                  <User className="h-4 w-4" />
                  <span className="max-w-[120px] truncate">{user.email}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem asChild>
                  <Link to="/dashboard" className="flex cursor-pointer items-center gap-2">
                    <LayoutDashboard className="h-4 w-4" />
                    Dashboard
                  </Link>
                </DropdownMenuItem>
                {showAdmin && (
                  <DropdownMenuItem asChild>
                    <Link to="/admin" className="flex cursor-pointer items-center gap-2">
                      <ShieldCheck className="h-4 w-4" />
                      Admin Dashboard
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem asChild>
                  <Link to="/create-campaign" className="flex cursor-pointer items-center gap-2">
                    <PlusCircle className="h-4 w-4" />
                    New Campaign
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={signOut} className="flex cursor-pointer items-center gap-2 text-destructive">
                  <LogOut className="h-4 w-4" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <>
              <Link to="/auth">
                <Button variant="ghost" size="sm">Sign in</Button>
              </Link>
              <Link to="/auth">
                <Button size="sm" className="bg-primary text-primary-foreground hover:bg-primary/90">Get Started</Button>
              </Link>
            </>
          )}
        </div>

        <button
          className="md:hidden"
          onClick={() => setMobileOpen(!mobileOpen)}
        >
          {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t bg-background px-4 py-4 md:hidden">
          <div className="flex flex-col gap-3">
            <Link to="/browse" onClick={() => setMobileOpen(false)} className="min-h-11 text-sm font-medium">
              Browse
            </Link>
            <Link to="/spotlight" onClick={() => setMobileOpen(false)} className="min-h-11 text-sm font-medium">
              Spotlight
            </Link>

            {user && (
              <Link to="/create-campaign" onClick={() => setMobileOpen(false)} className="text-sm font-medium">
                Start a Campaign
              </Link>
            )}
            {user ? (
              <>
                <Link to="/dashboard" onClick={() => setMobileOpen(false)} className="text-sm font-medium">
                  Dashboard
                </Link>
                {showAdmin && (
                  <Link to="/admin" onClick={() => setMobileOpen(false)} className="text-sm font-medium">
                    Admin Dashboard
                  </Link>
                )}
                <button onClick={() => { signOut(); setMobileOpen(false); }} className="text-left text-sm font-medium text-destructive">
                  Sign out
                </button>
              </>
            ) : (
              <Link to="/auth" onClick={() => setMobileOpen(false)}>
                <Button size="sm" className="w-full">Sign in</Button>
              </Link>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}
