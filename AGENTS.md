# Architecture rules
- Checkout return URLs use a validated browser-origin value rather than proxy request headers, so preview payments return to the originating site.
- Verified Stripe sessions share one server-only confirmation helper; donation status and campaign totals finalize atomically through a service-role-only RPC to avoid duplicate credits.