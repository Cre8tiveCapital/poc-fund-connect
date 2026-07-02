## Execution order (one continuous session once brand image + Resend decision are in)

### Phase 1 — Schema (one migration)
- `campaigns`: add `poc_verified` (bool), `community_campaign` (bool), `badge_report_count` (int), `video_url`, `gallery` (jsonb array of urls), `external_links` (jsonb array of `{label,url}`)
- New tables: `campaign_comments`, `campaign_updates`, `comment_reports`, `badge_reports`, `platform_donations`, `audit_log`, `contact_messages`
- All with RLS + GRANTs. `has_role` already exists; add `admin` policies where needed.
- Backfill: existing `is_poc_verified` → `poc_verified`.

### Phase 2 — Brand (Section D)
- Update `src/styles.css` tokens to match the uploaded reference (palette, type).
- Replace crown logo SVG + favicon to match reference.
- Sweep navbar/footer/buttons/badges/progress bars.
- POC-Owned = gold; Community Campaign = green — kept distinct.

### Phase 3 — Campaign media + editing (Section A)
- Create-campaign form: multi-photo upload to `campaign-photos` bucket, video URL, external links repeater.
- Campaign detail page: gallery carousel, embedded YouTube/Vimeo player, external links list under description.
- Dashboard: Edit button → `/dashboard/campaigns/$id/edit` reusing the create form.

### Phase 4 — POC verification (Section F)
- Create form: two mutually exclusive radios (POC-owned / Community Campaign / neither).
- Browse filter queries `poc_verified = true` live.
- Badge on card + detail page (gold vs green).
- Report Badge button + modal (reason dropdown + note) → `badge_reports`.
- DB trigger: when count ≥ 3, insert into `audit_log` and (if Resend linked) email safety@cosign.me.

### Phase 5 — Donations & tips (Section C)
- Donation form: tip presets $2.50/$5/$10 + custom, labeled "Support Cosign".
- "Love what Cosign is doing?" panel on campaign page → standalone Stripe session (no campaign, tip-only line item).
- New route `/support-cosign` with standalone donation form → same flow, tracked in `platform_donations`.

### Phase 6 — Community thread (Section E)
- Thread section on campaign page (chronological, read-only for logged-out).
- Donor message at checkout → auto-post after webhook flips donation to paid, as "X cosigned this".
- Logged-in non-donor "leave a message of support" form.
- Creator "Post update" from dashboard → shows as "Update from [Creator]" in distinct style.
- Report button on every item → `comment_reports`; hidden when reported until reviewed.
- Email batching: server fn triggered by insert, debounced with a scheduled cron route `/api/public/cron/thread-notifications` (or Postgres cron) that flushes pending notifications every 15 min. Requires Resend.

### Phase 7 — Content pages (Section G)
- Six routes: `/about`, `/poc-verification`, `/trust-and-safety`, `/help`, `/contact`, `/terms`.
- Each with route-specific `head()` metadata.
- Footer regrouped into Community / Support.
- Contact form → `contact_messages` table + Resend email to hello@cosign.me.

### Phase 8 — Security hardening (Section B, honest scope)
- **Ship real:** HSTS + CSP + X-Content-Type-Options + Referrer-Policy headers via `src/server.ts`. Zod validation everywhere (already partial). Honeypot fields on signup/login/donate/contact forms. RLS audit sweep across all tables. `audit_log` table + writes on admin actions / campaign edits / badge grant / badge remove. Email verification gate: block `createCampaign` server fn when `auth.user.email_confirmed_at` is null.
- **Cannot ship as described (call out honestly):**
  - **IP rate limiting**: Cloudflare Workers has no shared memory. Real rate limiting needs Durable Objects or an external store (Upstash). I'll add a lightweight in-request throttle + document the limitation, and recommend enabling Cloudflare's WAF rate-limiting rules at the edge (one-click in the Lovable hosting layer if/when exposed).
  - **CSRF**: TanStack server fns are same-origin POST + bearer-token; classic CSRF token isn't the right model. I'll enforce `Origin`/`Referer` checks in a middleware instead and document it.
  - **Behavioral bot detection**: honeypot + timing heuristic only. Anything real (Turnstile/hCaptcha) needs a provider key — I'll wire Cloudflare Turnstile if you want, one connector.
  - **"No sensitive data in DB"**: already true — only Stripe session IDs and emails are stored. I'll confirm and document.

## What I need from you before starting

1. **Re-upload the brand reference image** (Section D can't proceed without it).
2. **Resend**: link the connector now, or skip email features (contact form, thread batching, badge-report alerts) for a later pass?
3. **Cloudflare Turnstile** for bot protection: yes/no? (If no, honeypot + timing only.)

Reply with the image + those two answers and I'll run Phases 1–8 in one go.