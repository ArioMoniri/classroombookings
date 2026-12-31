/**
 * The shell must not call planning routes for people without planning.view: teachers got "Bu işlem için
 * yetkiniz yok" on every page because the sidebar badges (GET /requests NEEDS_REVIEW, GET /runs), the run
 * island (GET /runs) and the term switcher (GET /terms) asked anyway. The approvals count asks only with
 * approvals.decide. The planner case proves the spy sees those requests when they are allowed.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { useUiStore } from "@/stores/ui";

const nav = vi.hoisted(() => ({ pathname: "/bookings" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import { AppShell } from "./app-shell";

const TEACHER = ["book_single.create", "book_recur.create", "book_single.view_other_users"];
const PLANNER = [...TEACHER, "planning.view", "planning.edit"];

let calls: string[] = [];

function stubFetch(permissions: string[]) {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      calls.push(url);
      const path = new URL(url, "http://localhost").pathname;
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
      if (path === "/api/v1/auth/me") return json({ id: 7, email: "hoca@uni.edu.tr", username: "hoca", full_name: "Deniz Kaya", role: "TEACHER", permissions });
      if (path === "/api/v1/requests/meetings") return json({ items: [], total: 0, page: 1, page_size: 1 });
      if (path.startsWith("/api/v1/me/notifications") || path === "/api/v1/runs" || path === "/api/v1/terms" || path === "/api/v1/approvals/inbox") return json([]);
      return json({ detail: "not in this test" }, 404);
    }),
  );
}

function renderShell() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale="tr">
        <AppShell>
          <p>içerik</p>
        </AppShell>
      </I18nProvider>
    </QueryClientProvider>,
  );
}

const planningCalls = () => calls.filter((u) => /\/api\/v1\/(runs|requests|terms)(\/|\?|$)/.test(new URL(u, "http://localhost").pathname + "/"));

describe("teacher shell (no planning.view)", () => {
  beforeEach(() => {
    nav.pathname = "/bookings";
    useUiStore.getState().setPaletteOpen(true);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    useUiStore.getState().setPaletteOpen(false);
  });

  it("makes no /runs, /requests or /terms requests and no approvals inbox request", async () => {
    stubFetch(TEACHER);
    renderShell();
    await waitFor(() => expect(calls.some((u) => u.includes("/auth/me"))).toBe(true), { timeout: 15_000 });
    // let the permission-gated queries settle (they would start right after /auth/me answers)
    await waitFor(() => expect(calls.some((u) => u.includes("/me/notifications"))).toBe(true), { timeout: 15_000 });
    await new Promise((r) => setTimeout(r, 50));
    expect(planningCalls()).toEqual([]);
    expect(calls.some((u) => u.includes("/approvals/inbox"))).toBe(false);
  }, 30_000);

  it("a planner's shell does ask for runs, review counts and terms (the spy works)", async () => {
    stubFetch(PLANNER);
    renderShell();
    await waitFor(() => {
      const paths = planningCalls().map((u) => new URL(u, "http://localhost").pathname);
      expect(paths).toEqual(expect.arrayContaining(["/api/v1/runs", "/api/v1/terms", "/api/v1/requests/meetings"]));
    }, { timeout: 15_000 });
  }, 30_000);

  it("a planning URL shows the no-access page instead of mounting the page (no 403 toasts)", async () => {
    nav.pathname = "/import";
    stubFetch(TEACHER);
    renderShell();
    expect(await screen.findByText("Bu sayfaya erişiminiz yok", undefined, { timeout: 15_000 })).toBeInTheDocument();
    expect(screen.queryByText("içerik")).toBeNull();
    expect(planningCalls()).toEqual([]);
  }, 30_000);
});

describe("room for the tab bar", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    nav.pathname = "/bookings";
  });

  it("the page keeps it only where the tab bar is drawn", () => {
    stubFetch(PLANNER);
    const { container, unmount } = renderShell();
    expect(container.querySelector("#main")!.className).toContain("pb-[calc(6rem+");
    unmount();
    nav.pathname = "/generate";
    expect(renderShell().container.querySelector("#main")!.className).toContain("pb-[calc(0.75rem+");
  });
});

describe("the refusal screen (R17 NAI-001, NAI-005)", () => {
  afterEach(() => {
    nav.pathname = "/bookings";
    vi.unstubAllGlobals();
  });
  it.each([
    [TEACHER, "/generate", "/reserve", "Ana sayfaya git"],
    [TEACHER, "/moderation/learning", "/reserve", "Ana sayfaya git"],
    [PLANNER, "/moderation/learning", "/dashboard", "Özet'e git"],
  ])("%s on %s: one screen with a way out", async (permissions, path, home, label) => {
    nav.pathname = path;
    stubFetch(permissions);
    renderShell();
    expect(await screen.findByRole("heading", { name: "Bu sayfaya erişiminiz yok" })).toBeInTheDocument();
    expect(screen.queryByText("içerik")).toBeNull();
    const out = screen.getByTestId("no-access-home");
    expect(out).toHaveAttribute("href", home);
    expect(out).toHaveTextContent(label);
  });
});
