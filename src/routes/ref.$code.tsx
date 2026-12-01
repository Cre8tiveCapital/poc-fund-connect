import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/ref/$code")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const code = params.code.replace(/[^a-z0-9]/gi, "").slice(0, 32);
        const { signReferralCookie, REFERRAL_COOKIE_NAME } = await import("@/lib/referral-cookie");
        const secret = process.env["REFERRAL_COOKIE_SECRET"] ?? "";
        if (!secret || code.length < 3) {
          if (!secret) console.error("[referral] REFERRAL_COOKIE_SECRET is not set; link not recorded");
          return new Response(null, { status: 302, headers: { location: "/" } });
        }
        // Signed with the capture time so the 30-day window is enforced on the server.
        const value = await signReferralCookie(code, secret, Date.now());
        return new Response(null, {
          status: 302,
          headers: {
            location: "/",
            "set-cookie": `${REFERRAL_COOKIE_NAME}=${value}; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax; HttpOnly`,
          },
        });
      },
    },
  },
});
