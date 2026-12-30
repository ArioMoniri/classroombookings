/** Sign-out: the 401s it causes itself are not an expired session (run #263: /login?…reason=expired over "signed out"). */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { onUnauthorized, request, setSigningOut } from "@/lib/api/client";

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav }));
import { useSignOut } from "./use-sign-out";

const expired = vi.fn();
let off: () => void;
let offline = false;
beforeEach(() => {
  vi.clearAllMocks();
  offline = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/api/auth/logout")) {
        if (offline) throw new TypeError("offline");
        return new Response("{}", { status: 200 });
      }
      return new Response(JSON.stringify({ detail: "not signed in" }), { status: 401, headers: { "Content-Type": "application/json" } });
    }),
  );
  off = onUnauthorized(expired);
});
afterEach(() => {
  off();
  setSigningOut(false);
  vi.unstubAllGlobals();
});

const hook = () => {
  const client = new QueryClient();
  return renderHook(() => useSignOut(), { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> }).result.current;
};
const ask = () => request("/auth/me", { silent: true }).catch(() => undefined);

it("a 401 after signing out does not say the session expired; the next shell listens again", async () => {
  await ask();
  expect(expired).toHaveBeenCalledTimes(1);
  await hook()();
  expect(nav.push).toHaveBeenCalledWith("/login?reason=signed_out");
  await ask();
  expect(expired).toHaveBeenCalledTimes(1);
  // someone signs in: a new shell subscribes, and its 401 counts
  off();
  off = onUnauthorized(expired);
  await ask();
  expect(expired).toHaveBeenCalledTimes(2);
});

it("a sign-out that did not reach the server leaves the person signed in and listening", async () => {
  offline = true;
  await expect(hook()()).rejects.toThrow("offline");
  expect(nav.push).not.toHaveBeenCalled();
  await ask();
  expect(expired).toHaveBeenCalledTimes(1);
});
