import { createFileRoute } from "@tanstack/react-router";

// Monthly referral payouts. Called by the scheduler:
//   POST /api/public/cron/process-payouts with header  x-cron-secret: $CRON_SECRET
// All payout logic lives in src/lib/referral-payouts.server.ts.
export const Route = createFileRoute("/api/public/cron/process-payouts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["CRON_SECRET"];
        if (!secret) {
          return new Response("CRON_SECRET not configured", { status: 500 });
        }
        const { secretsMatch, buildPayoutDeps, runReferralPayouts } = await import("@/lib/referral-payouts.server");
        if (!(await secretsMatch(request.headers.get("x-cron-secret"), secret))) {
          return new Response("Unauthorized", { status: 401 });
        }
        if (!process.env["STRIPE_SECRET_KEY"]) {
          return new Response("Stripe not configured", { status: 500 });
        }
        try {
          const result = await runReferralPayouts(await buildPayoutDeps());
          return Response.json(result);
        } catch (err) {
          console.error("[payout] run failed", err);
          return new Response("Payout run failed", { status: 500 });
        }
      },
    },
  },
});
