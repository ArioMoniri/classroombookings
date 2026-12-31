// The page's hold (WelcomeSettle) reads what the guide's provider (WelcomeHost) puts in the query cache. The cache tells
// its listeners at once, and `useQuery` adds its query while it renders: "Cannot update a component (WelcomeSettle)
// while rendering a different component (WelcomeHost)" on every page load.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DESKTOP_MEDIA, makeState, mockMedia, resetWelcomeStore } from "@/components/welcome/test-helpers";
import { WelcomeProvider } from "@/components/welcome/welcome-provider";
import { I18nProvider } from "@/lib/i18n/provider";
import { WelcomeSettle } from "./welcome-settle";

vi.mock("next/navigation", () => ({
  usePathname: () => "/reserve",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("the guide's first request is noticed without an update in the middle of a render", async () => {
  resetWelcomeStore();
  mockMedia(DESKTOP_MEDIA);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(input instanceof Request ? input.url : String(input), "http://localhost").pathname;
      const body = path === "/api/v1/auth/me" ? { id: 7, email: "a@uni.edu.tr", username: "a", full_name: "A. T.", role: "TEACHER", permissions: ["room.view"] } : makeState();
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
  const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = (guide: boolean) => (
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale="tr">
        <WelcomeSettle>
          <h1>Sayfa</h1>
        </WelcomeSettle>
        {guide ? <WelcomeProvider /> : null}
      </I18nProvider>
    </QueryClientProvider>
  );
  // the guide is a chunk of its own (lazy-shell.tsx): it mounts when the hold is already listening
  const { rerender } = render(tree(false));
  expect(screen.getByTestId("page-settling")).toBeInTheDocument();
  rerender(tree(true));
  // the hold ends when the answer is in, so the read still follows the cache
  await waitFor(() => expect(screen.queryByTestId("page-settling")).toBeNull());
  expect(screen.getByRole("heading", { name: "Sayfa" })).toBeInTheDocument();
  expect(errors.mock.calls).toEqual([]);
});
