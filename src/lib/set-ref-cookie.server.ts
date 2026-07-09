import { setResponseHeader } from "@tanstack/react-start/server";

export function setRefCookie(code: string) {
  try {
    setResponseHeader(
      "set-cookie",
      `cosign_ref=${code}; Path=/; Max-Age=${60 * 60 * 24 * 30}; SameSite=Lax`,
    );
  } catch {
    /* no-op */
  }
}
