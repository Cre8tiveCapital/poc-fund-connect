
This is a large multi-system build. I'll ship it end-to-end in one pass, but a few pieces need explicit scope decisions before I start so I don't spend hours on the wrong thing. Please confirm or override the defaults below and I'll build straight through.

## What I will build (no confirmation needed)

### Section A — Ripple referrals
- Migration: `referral_codes`, `referrals`, `referral_earnings` tables with RLS + grants. Auto-generate a code for every existing + new profile via trigger on `profiles` insert.
- Route `/ref/$code` sets a `cosign_ref` cookie (30 days) and redirects to `/`.
- Attribution on donation: Stripe webhook reads the cookie (passed through checkout metadata), resolves tier 1 (direct referrer of the donor) and tier 2 (referrer of that referrer), writes `referral_earnings` using the referrer's `founding_cosigner_rate` for tier 1 and half of it for tier 2.
- Dashboard: new "Ripple Earnings" card — link + copy + Web Share API button, lifetime earnings, direct referral count, volume driven, recent events, animated progress bar toward next $10 payout threshold.
- Payout settings form (PayPal email OR Stripe payout email) stored on `profiles`.

### Section B — Founding Cosigner
- Add `founding_cosigner boolean` and `founding_cosigner_rate numeric(4,3) default 0.10` to `profiles`.
- Gold star badge component; render on public profile + campaign cards/detail. Tooltip copy exactly as specified.
- Admin toggle + slot counter (X / 100) in admin panel.

### Section C — Put It On Me
- Migration: add `fund_balance`, `fund_total_contributed`, `fund_total_granted`, `nominations_enabled`, `put_it_on_me_page_enabled` to a new `platform_settings` singleton table; add `is_nominator boolean` to `profiles`; new `nominations` and `grants` tables.
- Stripe webhook credits 10% of platform tip to `fund_balance` and increments cumulative contributed.
- Nominator form (visible only when `is_nominator` + `nominations_enabled`), admin review + approve UI, grant approval decrements balance, records grant, posts a `creator_update` in the campaign thread attributed "Cosign Grant — Put It On Me".
- `/put-it-on-me` route — returns 404 unless `put_it_on_me_page_enabled` OR the viewer is admin.

### Section D — Share on campaign pages
- New `ShareCampaign` block under the community thread: campaign URL with `?ref=<code>` appended when signed in; copy / X / Facebook buttons; signup CTA for logged-out visitors.

### Section E — Admin referral analytics
- New admin section: totals paid vs pending, top 10 by earnings, top 10 by volume, active code count, Tier 1/2 events per month (recharts bar), fund summary + grant history.

## Scope decisions I need from you (defaults in **bold**)

1. **Payouts to referrers and grant payments to creators** both require external transfer infrastructure. My default is to ship **record-keeping + admin "mark as paid" buttons + Resend emails**, and stub the actual PayPal/Stripe Connect transfer with a TODO. Fully automating PayPal Payouts + Stripe Connect Express onboarding for creators is easily another full build of this size on its own. Say "automate payouts" if you want me to attempt Stripe Connect Express onboarding for creators + Stripe Payouts for referrers in this same pass (PayPal Payouts API would need a separate PayPal connector you don't have yet — I'd skip PayPal either way).

2. **Monthly payout cron**: default is a `/api/public/cron/process-referral-payouts` route wired via `pg_cron` on the 1st of each month, which flips `paid_out=true` and sends the Resend summary email but does not move money (see #1).

3. **Resend**: I don't see a Resend connection in this project. Default is to **write the email helper against `process.env.RESEND_API_KEY` and no-op with a warning if the secret is missing**, then prompt you at the end to add it. Say "set up Resend now" if you want me to request the secret up front.

4. **Referral cookie on the Stripe checkout path**: donations currently go through `createCheckoutSession` → Stripe → webhook. I'll read the `cosign_ref` cookie in the server function that creates the session and pass it as `metadata.referral_code` so the webhook can attribute reliably. Confirm that's fine (it is the only clean way — cookies aren't available in the webhook itself).

5. **"Users table"**: the app has no `users` table — auth users live in `auth.users` and app data in `public.profiles`. I'll put all new columns (`referral_code` shortcut, `founding_cosigner`, `founding_cosigner_rate`, `is_nominator`, `payout_email`, `payout_method`) on `profiles`. Confirm.

## Order of operations

```text
1. Migration 1: profiles columns + referral tables + platform_settings + nominations/grants + triggers
2. Migration 2: backfill referral_codes for existing profiles, seed platform_settings row
3. Server fns: referrals, payouts, nominations, grants, platform-settings, admin-analytics
4. Stripe webhook: extend to write referral_earnings + credit fund_balance
5. UI: /ref/$code, dashboard Ripple + Payout Settings, Founding badge,
      ShareCampaign block, /put-it-on-me, admin panels (founding toggle,
      nominations queue, grants, analytics)
6. Cron route + email helpers
```

## Reply with

Either **"go with defaults"** or list overrides (e.g. "automate payouts, set up Resend now"). I'll build straight through after that with no further pauses.
