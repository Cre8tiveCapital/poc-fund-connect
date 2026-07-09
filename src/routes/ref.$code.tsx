import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/ref/$code")({
  beforeLoad: async ({ params }) => {
    const code = params.code.replace(/[^a-z0-9]/gi, "").slice(0, 32);
    if (typeof window === "undefined") {
      const { setRefCookie } = await import("@/lib/set-ref-cookie.server");
      setRefCookie(code);
    } else {
      document.cookie = `cosign_ref=${code}; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
    }
    throw redirect({ to: "/" });
  },
  component: () => null,
});
