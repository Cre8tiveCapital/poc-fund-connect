import { createFileRoute, redirect } from "@tanstack/react-router";
import { setResponseHeader } from "@tanstack/react-start/server";

export const Route = createFileRoute("/ref/$code")({
  beforeLoad: async ({ params }) => {
    // Set a cookie server-side, then redirect home.
    const code = params.code.replace(/[^a-z0-9]/gi, "").slice(0, 32);
    if (typeof window === "undefined") {
      // SSR path — set cookie via Set-Cookie header
      try {
        setResponseHeader(
          "set-cookie",
          `cosign_ref=${code}; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax`,
        );
      } catch { /* no-op */ }
    } else {
      // Client fallback
      document.cookie = `cosign_ref=${code}; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
    }
    throw redirect({ to: "/" });
  },
  component: () => null,
});
