/**
 * FLT R3 #58: a fresh device signs in and gets the account's appearance. Providers' ProfileThemeSync reads
 * GET /auth/profile once the shell's GET /auth/me is in the cache (never before: the sign-in page makes no request)
 * and applies `theme` to next-themes when it differs from the local choice.
 */
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMeFull } from "@/lib/api/shell-extra";

vi.mock("next/navigation", () => ({ usePathname: () => "/reserve", useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

import { Providers } from "./providers";

let calls: string[] = [];
function stubFetch(theme: string | undefined) {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const path = new URL(url, "http://localhost").pathname;
      calls.push(path);
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
      if (path === "/api/v1/auth/me") return json({ id: 7, email: "h@uni.edu.tr", username: "h", full_name: "D. K.", role: "TEACHER", permissions: ["book_single.create"] });
      if (path === "/api/v1/auth/profile") return json({ id: 7, role: "TEACHER", language: "tr", ...(theme ? { theme } : {}) });
      return json({ detail: "not in this test" }, 404);
    }),
  );
}

function Shell() {
  const me = useMeFull();
  return <p>{me.data ? "signed in" : "…"}</p>;
}

describe("#58 the account's theme is applied on sign-in", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", vi.fn((q: string) => ({ matches: false, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), onchange: null, dispatchEvent: vi.fn() })));
    window.localStorage.clear();
    document.documentElement.classList.remove("dark", "light");
  });
  afterEach(() => vi.unstubAllGlobals());

  it("a fresh browser (no localStorage.theme) renders html.dark from the profile's theme=dark, after one GET /auth/profile", async () => {
    stubFetch("dark");
    render(
      <Providers locale="tr">
        <Shell />
      </Providers>,
    );
    await screen.findByText("signed in");
    await waitFor(() => expect(document.documentElement.classList.contains("dark")).toBe(true));
    expect(calls.filter((p) => p === "/api/v1/auth/profile")).toHaveLength(1);
  });

  it("nobody signed in (no GET /auth/me in the cache): no profile request, no theme change", async () => {
    stubFetch("dark");
    render(
      <Providers locale="tr">
        <p>giriş</p>
      </Providers>,
    );
    await screen.findByText("giriş");
    await new Promise((r) => setTimeout(r, 50));
    expect(calls).not.toContain("/api/v1/auth/profile");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("a profile without the field (older backend) leaves the browser's choice alone", async () => {
    stubFetch(undefined);
    render(
      <Providers locale="tr">
        <Shell />
      </Providers>,
    );
    await screen.findByText("signed in");
    await waitFor(() => expect(calls).toContain("/api/v1/auth/profile"));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});
