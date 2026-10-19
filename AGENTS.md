# Architecture rules
- Donation forms and checkout validators share a browser-safe validation module so every payment entry point enforces the same donation boundaries before creating records or Stripe sessions.
- Campaign funding displays share a precise percentage formatter; progress bars expose actual values and a minimum visible fill for positive funding, so small donations never appear unfunded.
- Checkout return URLs use a validated browser-origin value rather than proxy request headers, so preview payments return to the originating site.
- Verified Stripe sessions share one server-only confirmation helper; donation status and campaign totals finalize atomically through a service-role-only RPC to avoid duplicate credits.