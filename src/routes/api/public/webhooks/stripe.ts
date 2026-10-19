import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/webhooks/stripe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const Stripe = (await import("stripe")).default;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { sendEmail } = await import("@/lib/email.server");

        const secret = process.env.STRIPE_SECRET_KEY;
        const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
        if (!secret || !webhookSecret) {
          return new Response("Stripe not configured", { status: 500 });
        }
        const stripe = new Stripe(secret);

        const sig = request.headers.get("stripe-signature");
        if (!sig) {
          console.warn("[stripe-webhook] missing signature header");
          return new Response("Missing signature", { status: 400 });
        }

        const body = await request.text();
        let event: import("stripe").Stripe.Event;
        try {
          event = await stripe.webhooks.constructEventAsync(body, sig, webhookSecret);
        } catch (err) {
          console.warn("[stripe-webhook] signature verification failed", (err as Error).message);
          return new Response(`Invalid signature`, { status: 400 });
        }

        // "completed" fires immediately for card/wallet; "async_payment_succeeded"
        // fires later for delayed methods (PayPal, some bank redirects). We ignore
        // "completed" when payment_status is "unpaid" and let the async event finalize.
        const isCompleted = event.type === "checkout.session.completed";
        const isAsyncPaid = event.type === "checkout.session.async_payment_succeeded";
        if (!isCompleted && !isAsyncPaid) {
          return new Response("ok");
        }
        if (isCompleted) {
          const s = event.data.object as import("stripe").Stripe.Checkout.Session;
          if (s.payment_status !== "paid" && s.payment_status !== "no_payment_required") {
            return new Response("ok");
          }
        }

        const session = event.data.object as import("stripe").Stripe.Checkout.Session;
        const { finalizeDonationSession } = await import("@/lib/donation-confirmation.server");
        await finalizeDonationSession(session);

        return new Response("ok");
      },
    },
  },
});
