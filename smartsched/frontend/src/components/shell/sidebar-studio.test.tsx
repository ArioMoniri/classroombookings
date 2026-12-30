// navigation-shell §3.1: on the Studio below 1440 px the sidebar starts as the icon rail; opening it there lasts for the
// visit and never changes the person's stored choice.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { useUiStore } from "@/stores/ui";

const nav = vi.hoisted(() => ({ pathname: "/generate" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import { Sidebar } from "./sidebar";

const real = window.matchMedia;
const at = (width: number) => {
  vi.stubGlobal("matchMedia", (q: string) => ({ ...real(q), media: q, matches: width <= Number(/max-width: ([\d.]+)px/.exec(q)?.[1] ?? 0) }));
};
const tree = () => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <I18nProvider initialLocale="tr">
      <Sidebar />
    </I18nProvider>
  </QueryClientProvider>
);
const collapsed = () => document.querySelector("aside")!.getAttribute("data-collapsed") === "true";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401, headers: { "content-type": "application/json" } })));
  useUiStore.setState({ sidebarCollapsed: false });
  nav.pathname = "/generate";
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("sidebar on the Studio", () => {
  it("is a rail at 1366 px, opens for the visit, and the stored choice stays", () => {
    at(1366);
    const view = render(tree());
    expect(collapsed()).toBe(true);
    fireEvent.click(screen.getByTestId("sidebar-toggle"));
    expect(collapsed()).toBe(false);
    expect(useUiStore.getState().sidebarCollapsed).toBe(false);

    nav.pathname = "/dashboard";
    view.rerender(tree());
    expect(collapsed()).toBe(false);
    nav.pathname = "/generate";
    view.rerender(tree());
    expect(collapsed()).toBe(true);
  });

  it("follows the stored choice at 1440 px and on every other page", () => {
    at(1440);
    const view = render(tree());
    expect(collapsed()).toBe(false);
    view.unmount();
    at(1366);
    nav.pathname = "/timetable";
    render(tree());
    expect(collapsed()).toBe(false);
    fireEvent.click(screen.getByTestId("sidebar-toggle"));
    expect(useUiStore.getState().sidebarCollapsed).toBe(true);
  });
});
