export function checkoutReturnOrigin(value: string): string {
  const url = new URL(value);
  const host = url.hostname;
  const local = host === "localhost" || host === "127.0.0.1";
  const allowed = host === "thecosign.app" || host === "www.thecosign.app" ||
    host.endsWith(".lovable.app") || host.endsWith(".lovableproject.com");
  if ((!local && (!allowed || url.protocol !== "https:")) ||
    (local && url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Invalid checkout return address");
  }
  return url.origin;
}