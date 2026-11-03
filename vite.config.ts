// @lovable.dev/vite-tanstack-config already includes tanstackStart, viteReact,
// tailwindcss, tsConfigPaths, nitro, etc. Inside the Lovable sandbox the
// nitro preset is forced to `cloudflare-module`; the `preset` override below
// only takes effect in external CI builds (e.g. Vercel).
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { loadEnv } from "vite";
import path from "node:path";

export default defineConfig(({ mode }) => {
  // Server secrets stay in process.env, never in client-side define values.
  Object.assign(process.env, loadEnv(mode, process.cwd(), ""));
  return {
  resolve: {
    alias: {
      "entities/decode": path.resolve(process.cwd(), "node_modules/entities/lib/decode.js"),
      "entities/escape": path.resolve(process.cwd(), "node_modules/entities/lib/escape.js"),
      "entities/lib/decode.js": path.resolve(process.cwd(), "node_modules/entities/lib/decode.js"),
      "entities/lib/encode.js": path.resolve(process.cwd(), "node_modules/entities/lib/encode.js"),
      entities: path.resolve(process.cwd(), "node_modules/entities"),
    },
  },
  tanstackStart: {
    // Custom SSR entry (src/server.ts) — wraps responses with security headers
    // and error handling. Works across nitro presets (Cloudflare + Vercel).
    server: { entry: "server" },
  },
  nitro: {
    // Target Vercel's serverless runtime when building outside the Lovable
    // sandbox. Nitro emits `.vercel/output/` (Build Output API v3), which
    // Vercel serves directly — SSR + server functions + API routes all work.
    // Ignored inside the Lovable sandbox (forced to cloudflare-module there).
    preset: "vercel",
  },
  };
});
