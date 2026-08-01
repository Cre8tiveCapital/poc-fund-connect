import { useSyncExternalStore } from "react";
import {
  getAuthServerSnapshot,
  getAuthSnapshot,
  subscribeAuth,
} from "@/lib/auth-store";

/**
 * Shared auth state. Backed by a single Supabase session subscription so that
 * every component reads the same session instead of racing its own
 * `getUser()` network call (a transient failure there used to look like a
 * surprise sign-out).
 */
export function useAuth() {
  const state = useSyncExternalStore(subscribeAuth, getAuthSnapshot, getAuthServerSnapshot);
  return {
    user: state.user,
    session: state.session,
    loading: state.loading,
    isAuthenticated: !!state.user,
  };
}
