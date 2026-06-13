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
            .select("id, campaign_id, amount, status")
            .eq("id", donationId)
            .single();

          if (!donation || donation.status === "paid") {
            return new Response("ok");
          }

          // Pull email/name from Stripe if missing
          const updates: Record<string, unknown> = { status: "paid" };
          if (session.customer_details?.email) updates.donor_email = session.customer_details.email;
          if (session.customer_details?.name) updates.donor_name = session.customer_details.name;

          await supabaseAdmin.from("donations").update(updates).eq("id", donationId);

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
