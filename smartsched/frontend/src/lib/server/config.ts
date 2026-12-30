import "server-only";

export const AUTH_COOKIE = "smartsched_token";
/** Fallback only: the login handler uses the backend token lifetime (`expires_in`, 12 h by default). */
export const COOKIE_MAX_AGE = 60 * 60 * 12;

/** `next build` writes NEXT_PUBLIC_API_URL into the server code, so a finished build always talks to the backend it was
 * built for. BACKEND_URL (read when the server starts, unset in production) points the same build at another one: the
 * browser tests' empty install (playwright.config.ts). */
export function backendBaseUrl(): string {
  return (process.env.BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
}
