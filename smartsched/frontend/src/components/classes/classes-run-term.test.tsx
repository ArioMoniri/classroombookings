/** FL-R14-ADM-007: /requests?run=5 of another term opened on the active term's classes first (or for good). */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const terms = [{ id: 4, code: "2027-BAHAR", name: "Bahar 2027" }, { id: 2, code: "2026-GUZ", name: "Güz 2026-27" }];
const seen = vi.hoisted(() => ({ run: { data: undefined as unknown, isPending: true }, classes: [] as unknown[][] }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("run=5"), usePathname: () => "/requests", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/components/shell/term-switcher", async (orig) => ({ ...(await orig<typeof import("@/components/shell/term-switcher")>()), useActiveTerm: () => ({ term: terms[0], terms, setTerm: vi.fn() }) }));
vi.mock("@/lib/api/hooks", async (orig) => ({ ...(await orig<typeof import("@/lib/api/hooks")>()), useRun: () => seen.run }));
vi.mock("@/lib/api/classes", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/classes")>()),
  useClasses: (...a: unknown[]) => {
    seen.classes.push(a);
    return { data: undefined, isLoading: true, isError: false, refetch: vi.fn() };
  },
}));
import { ClassesPage } from "./classes-page";

afterEach(() => vi.unstubAllGlobals());

it("the list waits for the run and then asks for the run's own term", async () => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise<never>(() => undefined)));
  const ui = () => (
    <QueryClientProvider client={client}>
      <I18nProvider initialLocale="tr"><ClassesPage /></I18nProvider>
    </QueryClientProvider>
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { rerender } = render(ui());
  expect(seen.classes.every(([term]) => term === null)).toBe(true);
  seen.run = { data: { id: 5, term_id: 2, kind: "COURSE" }, isPending: false };
  await act(async () => rerender(ui()));
  await waitFor(() => expect(seen.classes.at(-1)).toEqual([2, expect.anything(), 5]));
  expect(seen.classes.some(([term]) => term === 4)).toBe(false);
});
