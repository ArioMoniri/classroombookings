/**
 * Whether the session cookies carry `Secure` (`COOKIE_SECURE`; deploy/README.md "TLS").
 * - unset (default): always in production, never in development;
 * - `auto`: as the browser reached the site, from the `X-Forwarded-Proto` nginx writes. Plain-http sign-ins from another
 *   machine then work instead of bouncing back to /login; an answer without the header stays Secure;
 * - `true` / `false`: fixed.
 */
export function cookieSecure(headers: Headers): boolean {
  const mode = (process.env.COOKIE_SECURE ?? "").trim().toLowerCase();
  if (mode === "true" || mode === "false") return mode === "true";
  if (process.env.NODE_ENV !== "production") return false;
  if (mode !== "auto") return true;
  // a chain of proxies writes "https,http": the first one is what the browser used
  const proto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  return proto !== "http";
}
