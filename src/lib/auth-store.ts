import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

type AuthState = {
  user: User | null;
  session: Session | null;
  loading: boolean;
};

let state: AuthState = { user: null, session: null, loading: true };
const listeners = new Set<() => void>();
let initialized = false;

const serverSnapshot: AuthState = { user: null, session: null, loading: true };

function setState(next: Partial<AuthState>) {
  const merged = { ...state, ...next };
  if (
    merged.user?.id === state.user?.id &&
    merged.session?.access_token === state.session?.access_token &&
    merged.loading === state.loading
  ) {
    return;
  }
  state = merged;
  listeners.forEach((l) => l());
}

function init() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  // Read the persisted session first. This is synchronous-ish and does not
  // depend on the network, so a flaky /user call can never "sign the user out".
  supabase.auth
    .getSession()
    .then(({ data }) => {
      setState({ session: data.session ?? null, user: data.session?.user ?? null, loading: false });
    })
    .catch(() => setState({ loading: false }));

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      setState({ user: null, session: null, loading: false });
      return;
    }
    // TOKEN_REFRESHED / SIGNED_IN / USER_UPDATED / INITIAL_SESSION:
    // never clear an existing session just because a payload arrived empty.
    if (session) {
      setState({ user: session.user, session, loading: false });
    } else {
      setState({ loading: false });
    }
  });
}

export function subscribeAuth(listener: () => void) {
  init();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAuthSnapshot() {
  return state;
}

export function getAuthServerSnapshot() {
  return serverSnapshot;
}

/** Force a token refresh (used by the inactivity dialog's "Stay signed in"). */
export async function refreshSession() {
  const { data, error } = await supabase.auth.refreshSession();
  if (!error && data.session) {
    setState({ session: data.session, user: data.session.user, loading: false });
  }
  return { session: data?.session ?? null, error };
}
