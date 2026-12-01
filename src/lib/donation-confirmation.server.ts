import type Stripe from "stripe";

/** Only call with a Stripe-retrieved session or a signature-verified event. */
export async function finalizeDonationSession(session: Stripe.Checkout.Session) {
  if (session.payment_status !== "paid") return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { sendEmail } = await import("@/lib/email.server");
  const { sendDonorReceipt } = await import("@/lib/donor-receipt.server");
        const donationId = session.metadata?.donation_id;
        if (!donationId) return;

        const { data: donation } = await supabaseAdmin
          .from("donations")
          .select("id, campaign_id, amount, tip_amount, status, message, is_anonymous, donor_name, donor_email, team_member_id, campaign_referral_id, donor_id")
          .eq("id", donationId)
          .single();

        if (!donation || donation.status === "paid") {
          return;
        }
        if (session.currency !== "usd" || session.amount_total !== Math.round((Number(donation.amount) + Number(donation.tip_amount)) * 100)) {
          throw new Error("Payment amount does not match donation");
        }

        const resolvedName = session.customer_details?.name ?? donation.donor_name;
        const resolvedEmail = session.customer_details?.email ?? donation.donor_email ?? null;

        const { data: finalized, error: finalizeError } = await supabaseAdmin.rpc("finalize_stripe_donation", {
          _donation_id: donationId, _session_id: session.id,
          _name: resolvedName ?? "Supporter", _email: resolvedEmail ?? "",
        });
        if (finalizeError) throw new Error("Could not confirm donation");
        if (!finalized) return;

        // Auto-post donor message to thread
        if (donation.message && donation.message.trim().length > 0) {
          await supabaseAdmin.from("campaign_comments").insert({
            campaign_id: donation.campaign_id,
            author_name: donation.is_anonymous ? "Anonymous" : (resolvedName ?? "Supporter"),
            body: donation.message.trim(),
            kind: "donor_message",
            donation_id: donation.id,
          });
        }

        // Credit campaign
        const { data: campaign } = await supabaseAdmin
          .from("campaigns")
          .select("id, title, amount_raised, donor_count, creator_id")
          .eq("id", donation.campaign_id)
          .single();

        // ---- Personal share link + team member attribution ----
        let referralOwnerUserId: string | null = null;
        if (donation.campaign_referral_id) {
          const { data: cr } = await supabaseAdmin
            .from("campaign_referrals")
            .select("id, user_id, donation_count, amount_raised")
            .eq("id", donation.campaign_referral_id)
            .maybeSingle();
          if (cr) {
            referralOwnerUserId = cr.user_id;
            await supabaseAdmin
              .from("campaign_referrals")
              .update({
                donation_count: (cr.donation_count ?? 0) + 1,
                amount_raised: Number(cr.amount_raised ?? 0) + Number(donation.amount),
              })
              .eq("id", cr.id);
          }
        }

        if (donation.team_member_id) {
          const { data: tm } = await supabaseAdmin
            .from("team_members")
            .select("id, personal_raised")
            .eq("id", donation.team_member_id)
            .maybeSingle();
          if (tm) {
            await supabaseAdmin
              .from("team_members")
              .update({ personal_raised: Number(tm.personal_raised ?? 0) + Number(donation.amount) })
              .eq("id", tm.id);
          }
        }

        // ---- Donor receipt email ----
        const tipCents = Number(session.metadata?.tip_amount_cents ?? "0");
        const tipAmount = tipCents / 100;
        if (resolvedEmail) {
          try {
            await sendDonorReceipt({
              donationId: donation.id,
              email: resolvedEmail,
              donorName: resolvedName ?? undefined,
              campaignTitle: campaign?.title,
              campaignId: donation.campaign_id,
              donationAmount: Number(donation.amount),
              tipAmount: Number(donation.tip_amount),
            });
          } catch (e) { console.warn("donor receipt email failed", e); }
        }

        // ---- Creator "your campaign was funded" email ----
        if (campaign?.creator_id) {
          try {
            const { data: creator } = await supabaseAdmin
              .from("profiles").select("user_id, name").eq("id", campaign.creator_id).maybeSingle();
            if (creator?.user_id) {
              const { data: creatorAuth } = await supabaseAdmin.auth.admin.getUserById(creator.user_id);
              if (creatorAuth?.user?.email) {
                await sendEmail({
                  to: creatorAuth.user.email,
                  subject: `New donation on ${campaign.title}`,
                  html: `<h2>You just got a cosign 💌</h2>
                    <p>Hi ${creator.name ?? "there"},</p>
                    <p><strong>${donation.is_anonymous ? "An anonymous supporter" : (resolvedName ?? "A supporter")}</strong> donated <strong>$${Number(donation.amount).toFixed(2)}</strong> to <strong>${campaign.title}</strong>.</p>
                    ${donation.message ? `<blockquote style="border-left:3px solid #e2a72b;padding-left:12px;color:#333;">"${donation.message}"</blockquote>` : ""}
                    <p><a href="https://thecosign.app/campaigns/${campaign.id}" style="color:#e2a72b;">View your campaign →</a></p>`,
                });
              }
            }
          } catch (e) { console.warn("creator email failed", e); }
        }

        // ---- Community fund + referral earnings ----
        if (tipAmount > 0) {
          const fundCredit = +(tipAmount * 0.1).toFixed(2);
          try {
            await supabaseAdmin.rpc("increment_fund_balance", { _amount: fundCredit });
            await supabaseAdmin.from("fund_contributions").insert({
              donation_id: donation.id,
              tip_amount: tipAmount,
              contribution_amount: fundCredit,
            });
          } catch (e) {
            console.error("[fund] increment failed", e);
          }

          // Referral attribution. Never allowed to fail the donation itself.
          try {
            const { isSamePerson } = await import("@/lib/referral-cookie");
            const donorEmails = [resolvedEmail, donation.donor_email];
            const donorUserIds: Array<string | null> = [donation.donor_id ?? null];
            for (const email of new Set(donorEmails.filter((e): e is string => !!e).map((e) => e.trim().toLowerCase()))) {
              const { data: uid, error: lookupError } = await supabaseAdmin.rpc("user_id_by_email", { _email: email });
              if (lookupError) console.warn("[referral] donor lookup failed", lookupError);
              else if (uid) donorUserIds.push(uid);
            }
            const emailCache = new Map<string, string | null>();
            const isDonor = async (userId: string) => {
              if (!emailCache.has(userId)) {
                const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
                emailCache.set(userId, data?.user?.email ?? null);
              }
              return isSamePerson(
                { userId, email: emailCache.get(userId) ?? null },
                { userIds: donorUserIds, emails: donorEmails },
              );
            };

            // Candidates in priority order; a donor's own link is skipped (self-referral).
            const candidates: string[] = [];
            const refCode = (session.metadata?.referral_code ?? "").trim();
            if (refCode) {
              const { data: rc } = await supabaseAdmin
                .from("referral_codes").select("user_id").eq("code", refCode).maybeSingle();
              if (rc) candidates.push(rc.user_id);
            }
            if (referralOwnerUserId) candidates.push(referralOwnerUserId);
            const windowStart = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
            for (const donorUid of donorUserIds) {
              if (!donorUid) continue;
              // The donor's own referrer counts only within 30 days of the referral.
              const { data: r1 } = await supabaseAdmin
                .from("referrals").select("referrer_user_id")
                .eq("referred_user_id", donorUid).eq("tier", 1)
                .gte("created_at", windowStart).maybeSingle();
              if (r1) candidates.push(r1.referrer_user_id);
            }

            let referrerUserId: string | null = null;
            for (const candidate of candidates) {
              if (await isDonor(candidate)) continue;
              referrerUserId = candidate;
              break;
            }

            if (referrerUserId) {
              await recordReferralEarning({
                supabaseAdmin, sendEmail, referrerUserId, donation, tipAmount, tier: 1,
              });
              const { data: r2 } = await supabaseAdmin
                .from("referrals").select("referrer_user_id")
                .eq("referred_user_id", referrerUserId).eq("tier", 1).maybeSingle();
              const second = r2?.referrer_user_id;
              if (second && second !== referrerUserId && !(await isDonor(second))) {
                await recordReferralEarning({
                  supabaseAdmin, sendEmail, referrerUserId: second, donation, tipAmount, tier: 2, halfRate: true,
                });
              }
            }
          } catch (e) {
            console.error("[referral] attribution failed", e);
          }
        }

}
async function recordReferralEarning(args: {
  supabaseAdmin: any;
  sendEmail: typeof import("@/lib/email.server").sendEmail;
  referrerUserId: string;
  donation: { id: string; amount: number | string };
  tipAmount: number;
  tier: number;
  halfRate?: boolean;
}) {
  const { supabaseAdmin, sendEmail, referrerUserId, donation, tipAmount, tier, halfRate } = args;
  const { data: prof } = await supabaseAdmin
    .from("profiles").select("founding_cosigner_rate, name").eq("user_id", referrerUserId).maybeSingle();
  const baseRate = Number(prof?.founding_cosigner_rate ?? 0.1);
  const rate = halfRate ? baseRate / 2 : baseRate;
  const amount = +(tipAmount * rate).toFixed(2);
  if (amount <= 0) return;

  const { error: insertError } = await supabaseAdmin.from("referral_earnings").insert({
    referrer_user_id: referrerUserId,
    donation_id: donation.id,
    tip_amount: tipAmount,
    donation_amount: Number(donation.amount),
    earning_percentage: rate,
    earning_amount: amount,
    tier,
  });
  if (insertError) {
    // A unique violation is a replayed confirmation: the earning already exists.
    if (insertError.code === "23505") return;
    console.error("[referral] earning insert failed", insertError);
    await supabaseAdmin.from("payout_errors").insert({
      user_id: referrerUserId,
      kind: "referral_earning_insert",
      amount,
      error_message: String(insertError.message ?? insertError),
      context: { donation_id: donation.id, tier, error_code: insertError.code ?? null },
    });
    return;
  }

  // Immediate notify email (batching would require queue infra — noted as future work)
  try {
    const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(referrerUserId);
    if (authUser?.user?.email) {
      await sendEmail({
        to: authUser.user.email,
        subject: `You just earned $${amount.toFixed(2)} on Cosign`,
        html: `<h2>Ripple earning 🌊</h2>
          <p>Hi ${prof?.name ?? "there"},</p>
          <p>A donation attributed to your referral (Tier ${tier}) just earned you <strong>$${amount.toFixed(2)}</strong>.</p>
          <p><a href="https://thecosign.app/dashboard?tab=ripple" style="color:#e2a72b;">View your Ripple dashboard →</a></p>`,
      });
    }
  } catch (e) { console.warn("referral notify email failed", e); }
}
