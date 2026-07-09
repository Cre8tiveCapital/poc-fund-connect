import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/ref/$code")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const code = params.code.replace(/[^a-z0-9]/gi, "").slice(0, 32);
        return new Response(null, {
          status: 302,
          headers: {
            location: "/",
            "set-cookie": `cosign_ref=${code}; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax`,
          },
        });
      },
    },
  },
});
