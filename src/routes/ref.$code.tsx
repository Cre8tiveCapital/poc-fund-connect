import { createFileRoute, redirect } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";

const applyRefCookie = createIsomorphicFn()
  .client((code: string) => {
    document.cookie = `cosign_ref=${code}; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
  })
  .server((code: string) => {
    // Server-only imports are safe here — this branch is stripped from the client bundle.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { setResponseHeader } = require("@tanstack/react-start/server") as typeof import("@tanstack/react-start/server");
    try {
      setResponseHeader(
        "set-cookie",
        `cosign_ref=${code}; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax`,
      );
    } catch {
      /* no-op */
    }
  });

export const Route = createFileRoute("/ref/$code")({
  beforeLoad: ({ params }) => {
    const code = params.code.replace(/[^a-z0-9]/gi, "").slice(0, 32);
    applyRefCookie(code);
    throw redirect({ to: "/" });
  },
  component: () => null,
});
