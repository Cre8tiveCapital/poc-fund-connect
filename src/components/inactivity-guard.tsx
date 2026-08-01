import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { refreshSession } from "@/lib/auth-store";
import { supabase } from "@/integrations/supabase/client";

/** Total idle time before sign-out. */
const IDLE_LIMIT_MS = 60 * 60 * 1000; // 60 minutes
/** How long the "Are you still there?" dialog counts down. */
const WARNING_MS = 2 * 60 * 1000; // 2 minutes

const ACTIVITY_EVENTS = [
  "mousedown",
  "mousemove",
  "keydown",
  "scroll",
  "touchstart",
  "wheel",
  "visibilitychange",
] as const;

function formatCountdown(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function InactivityGuard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [warning, setWarning] = useState(false);
  const [remaining, setRemaining] = useState(WARNING_MS);
  const lastActivity = useRef(Date.now());
  const warningRef = useRef(false);

  warningRef.current = warning;

  const signOutNow = useCallback(
    async (reason?: "inactivity") => {
      setWarning(false);
      await queryClient.cancelQueries();
      queryClient.clear();
      await supabase.auth.signOut();
      navigate({
        to: "/auth",
        search: reason ? { reason } : undefined,
        replace: true,
      });
    },
    [navigate, queryClient],
  );

  // Track activity anywhere in the app.
  useEffect(() => {
    if (!user) return;
    const onActivity = () => {
      // Activity while the dialog is up should not silently dismiss it.
      if (warningRef.current) return;
      lastActivity.current = Date.now();
    };
    ACTIVITY_EVENTS.forEach((evt) =>
      window.addEventListener(evt, onActivity, { passive: true }),
    );
    return () => {
      ACTIVITY_EVENTS.forEach((evt) => window.removeEventListener(evt, onActivity));
    };
  }, [user]);

  // Idle ticker + keep-alive token refresh.
  useEffect(() => {
    if (!user) {
      setWarning(false);
      return;
    }
    lastActivity.current = Date.now();
    let lastRefresh = Date.now();

    const tick = setInterval(() => {
      const idle = Date.now() - lastActivity.current;

      if (!warningRef.current && idle >= IDLE_LIMIT_MS - WARNING_MS) {
        setWarning(true);
        setRemaining(WARNING_MS);
        return;
      }

      if (warningRef.current) {
        const left = IDLE_LIMIT_MS - idle;
        setRemaining(left);
        if (left <= 0) void signOutNow("inactivity");
        return;
      }

      // Active user: proactively refresh the access token every 20 minutes so
      // a short-lived JWT can never expire mid-session.
      if (Date.now() - lastRefresh > 20 * 60 * 1000) {
        lastRefresh = Date.now();
        void refreshSession();
      }
    }, 1000);

    return () => clearInterval(tick);
  }, [user, signOutNow]);

  const staySignedIn = async () => {
    lastActivity.current = Date.now();
    setWarning(false);
    await refreshSession();
  };

  if (!user) return null;

  return (
    <Dialog open={warning} onOpenChange={(open) => !open && void staySignedIn()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Are you still there?</DialogTitle>
          <DialogDescription>
            You'll be signed out soon due to inactivity.
          </DialogDescription>
        </DialogHeader>
        <p className="text-center text-2xl font-semibold tabular-nums text-foreground">
          Signing out in {formatCountdown(remaining)}
        </p>
        <DialogFooter className="gap-2 sm:justify-center">
          <Button variant="outline" onClick={() => void signOutNow()}>
            Sign out
          </Button>
          <Button onClick={() => void staySignedIn()}>Stay signed in</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
