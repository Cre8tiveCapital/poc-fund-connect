import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/webhooks/stripe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const Stripe = (await import("stripe")).default;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const secret = process.env.STRIPE_SECRET_KEY;
        const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
        if (!secret || !webhookSecret) {
          return new Response("Stripe not configured", { status: 500 });
        }
        const stripe = new Stripe(secret);

        const sig = request.headers.get("stripe-signature");
        if (!sig) return new Response("Missing signature", { status: 400 });

        const body = await request.text();
        let event: import("stripe").Stripe.Event;
        try {
          event = await stripe.webhooks.constructEventAsync(body, sig, webhookSecret);
        } catch (err) {
          return new Response(`Invalid signature: ${(err as Error).message}`, { status: 400 });
        }

        if (event.type === "checkout.session.completed") {
          const session = event.data.object as import("stripe").Stripe.Checkout.Session;
          const donationId = session.metadata?.donation_id;
          if (!donationId) return new Response("ok");

          const { data: donation } = await supabaseAdmin
            .from("donations")
            .select("id, campaign_id, amount, status, message, is_anonymous, donor_name")
            .eq("id", donationId)
            .single();

          if (!donation || donation.status === "paid") {
            return new Response("ok");
          }

          const resolvedName = session.customer_details?.name ?? donation.donor_name;

          // Pull email/name from Stripe if missing
          await supabaseAdmin
            .from("donations")
            .update({
              status: "paid",
              donor_email: session.customer_details?.email ?? undefined,
              donor_name: resolvedName ?? undefined,
            })
            .eq("id", donationId);

          // Auto-post a "cosigned" thread entry
          if (donation.message && donation.message.trim().length > 0) {
            await supabaseAdmin.from("campaign_comments").insert({
              campaign_id: donation.campaign_id,
              author_name: donation.is_anonymous ? "Anonymous" : (resolvedName ?? "Supporter"),
              body: donation.message.trim(),
              kind: "donor_message",
              donation_id: donation.id,
            });
          }

          // Credit campaign with the DONATION amount only — tip goes to the platform.
          const { data: campaign } = await supabaseAdmin
            .from("campaigns")
            .select("amount_raised, donor_count")
            .eq("id", donation.campaign_id)
            .single();

          if (campaign) {
            await supabaseAdmin
              .from("campaigns")
              .update({
                amount_raised: Number(campaign.amount_raised) + Number(donation.amount),
                donor_count: (campaign.donor_count ?? 0) + 1,
              })
              .eq("id", donation.campaign_id);
          }
        }

        return new Response("ok");
      },
    },
  },
});
