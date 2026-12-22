# Environment Variables

This document covers the nine environment variables requested for deployment. It intentionally contains **no real values**. Store secrets in the hosting platform's environment-variable or secret manager, and never commit populated `.env` files.

## Exposure rules

- Variables prefixed with `VITE_` are included in the browser bundle. Use them only for public configuration.
- Variables without that prefix are server-only in this application. Read them through `process.env` inside server handlers; never expose them to browser code.
- A publishable key is not a service-role key. Never put a service-role key in a `VITE_` variable or any client-side file.
- Keep test and live credentials separate, especially Stripe keys and webhook signing secrets.

## Variable reference

| Variable | Exposure | Current status | Purpose |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | Public browser configuration | **Required** | URL of the Lovable Cloud data and auth project. Used by the shared client during browser rendering and server-side rendering in `src/integrations/supabase/client.ts`. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Public browser configuration | **Required** | Publishable (anon) key for data and auth requests. Row-level security must protect all data; this is not an administrative key. Used in `src/integrations/supabase/client.ts`. |
| `VITE_SUPABASE_PROJECT_ID` | Public browser configuration if used | **Not currently read by the app** | Public project identifier reserved for deployment or external tooling that expects it. It is not a password or API key. Do not add it to client code unless a tool actually needs it. |
| `STRIPE_SECRET_KEY` | **Server-only secret** | **Required for payments and payouts** | Authenticates Stripe API calls for donation checkout, Stripe Connect onboarding, referral payouts, and related administrative operations. Used by server functions and the Stripe webhook. Never expose it through a `VITE_` variable. |
| `STRIPE_WEBHOOK_SECRET` | **Server-only secret** | **Required for webhook verification** | Signing secret for the configured Stripe webhook endpoint. `src/routes/api/public/webhooks/stripe.ts` requires the `Stripe-Signature` header and verifies every request with this value. This is distinct from `STRIPE_SECRET_KEY` and must match the endpoint's test or live mode. |
| `STRIPE_PUBLISHABLE_KEY` | Public when deliberately exposed by client integration | **Not currently read by the app** | Reserved for a future browser-side Stripe.js integration. The current hosted Stripe Checkout flow creates sessions on the server and does not need this variable. This exact name is not automatically exposed by Vite; do not substitute a secret key. |
| `RESEND_API_KEY` | **Server-only secret** | **Optional; used by the Resend email helper** | Authenticates sends through `src/lib/email.server.ts` for notification paths that still use that helper. If absent, that helper skips the send and reports `missing_api_key`. Managed contact messages and other platform-managed email templates do not use this key. |
| `CRON_SECRET` | **Server-only secret** | **Required for scheduled routes** | Shared secret used to authenticate scheduled calls to `/api/public/cron/process-payouts` and `/api/public/cron/send-comment-digests`. The scheduler sends it in the `x-cron-secret` header. Use a long, randomly generated value and never expose it publicly. |
| `ANTHROPIC_API_KEY` | **Server-only secret if introduced** | **Not currently read by the app** | Reserved for a direct Anthropic API integration. Current AI moderation uses the Lovable AI Gateway instead, so no Anthropic key is needed for the existing flow. Never add this key to browser code. |

## Blank configuration template

Copy only the variable names into the appropriate environment manager, then supply real values there. Blank entries below are intentional and are not usable configuration values.

```dotenv
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
VITE_SUPABASE_PROJECT_ID=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_PUBLISHABLE_KEY=
RESEND_API_KEY=
CRON_SECRET=
ANTHROPIC_API_KEY=
```

## Deployment notes

1. Configure public `VITE_` values separately from server secrets in the hosting provider.
2. Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` from the same Stripe mode, and configure the webhook signing secret for the deployed webhook URL.
3. Set `CRON_SECRET` in both the application environment and the scheduler that calls the cron endpoints.
4. Do not set unused optional keys unless the corresponding integration is enabled.
5. After changing environment values, rebuild or redeploy the external host so build-time public values and runtime server values are refreshed.
