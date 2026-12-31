/**
 * Flow-loop round 1 (#9): React #418 on /moderation/me (desktop, 3 of 4 loads) although the page sits in a
 * HydrationGate. The differing markup was outside the gate: TopBar's `useBreadcrumbs` read `can("planning.view")`
 * straight from the /auth/me query. TopBar hydrates in its own Suspense boundary, so when /auth/me had already
 * answered (the shell root hydrates first and starts the fetch), a teacher's trail went from the server's two crumbs
 * ("Planlama / Taleplerim", capsule rendered) to one (no capsule): an element-level mismatch. The server snapshot of
 * the hydration pass must ignore the cache; the live value applies after hydration.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HydrationGate } from "@/components/common/hydration-gate";
import { I18nProvider } from "@/lib/i18n/provider";

const nav = vi.hoisted(() => ({ pathname: "/moderation/me" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import { useBreadcrumbs } from "./top-bar";

/** TopBar's trail: the capsule exists only with more than one crumb (`trail = crumbs.length > 1`). */
function Trail() {
  const crumbs = useBreadcrumbs();
  return crumbs.length > 1 ? (
    <nav data-testid="trail">
      <ol>
        {crumbs.map((c) => (
          <li key={c.href}>{c.label}</li>
        ))}
      </ol>
    </nav>
  ) : (
    <p data-testid="single">{crumbs[0]?.label}</p>
  );
}

// a teacher (no planning.view) in the shape of GET /auth/me as lib/api/shell-extra `useMeFull` caches it (the hook
// TopBar's usePermissions reads; KVKK: initials only)
const ME_FULL_KEY = ["me", "full"];
const TEACHER_ME = { id: 7, email: "d.k@uni.edu.tr", username: "dk", full_name: "D. K.", role: "TEACHER", permissions: ["book_single.create"], force_password_reset: false };

const wrap = (client: QueryClient, node: React.ReactNode) => (
  <QueryClientProvider client={client}>
    <I18nProvider initialLocale="tr">{node}</I18nProvider>
  </QueryClientProvider>
);

const roots: Root[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) act(() => r.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

/** Server HTML from an empty cache, hydrated on a client whose cache already holds the data (the race). */
async function hydrateAfterData(node: React.ReactNode, seed: (client: QueryClient) => void) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } })));
  const container = document.createElement("div");
  container.innerHTML = renderToString(wrap(new QueryClient(), node));
  document.body.append(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  seed(client);
  const errors: string[] = [];
  await act(async () => {
    roots.push(hydrateRoot(container, wrap(client, node), { onRecoverableError: (e) => errors.push(String(e)) }));
  });
  return { container, errors };
}

describe("TopBar breadcrumbs hydrate without a mismatch when /auth/me answered first (#9)", () => {
  it("a teacher on /moderation/me: the server's trail is kept through hydration, then settles to 'Taleplerim'", async () => {
    nav.pathname = "/moderation/me";
    const { container, errors } = await hydrateAfterData(<Trail />, (c) => c.setQueryData(ME_FULL_KEY, TEACHER_ME));
    expect(errors).toEqual([]);
    // after hydration the live value applies: one crumb, no capsule (T-R2-08)
    expect(container.querySelector("[data-testid=trail]")).toBeNull();
    expect(container.querySelector("[data-testid=single]")?.textContent).toBe("Taleplerim");
  });

  it("the server renders the planner trail for /moderation/me (what the client must match first)", () => {
    nav.pathname = "/moderation/me";
    const html = renderToString(wrap(new QueryClient(), <Trail />));
    expect(html).toContain('data-testid="trail"');
  });
});

describe("HydrationGate (the page's own wrapper) renders the same placeholder on both sides", () => {
  it("hydrates without a recoverable error and then shows the live view", async () => {
    const { container, errors } = await hydrateAfterData(
      <HydrationGate>
        <p data-testid="live">canlı</p>
      </HydrationGate>,
      () => undefined,
    );
    expect(errors).toEqual([]);
    expect(container.querySelector("[data-testid=live]")?.textContent).toBe("canlı");
  });
});
