/** T-R2-02 (pod runs 255/256): /admin/holidays asks for its list once, for the chosen term, so a row (and the focus on its
 * "sil") is never rebuilt when the terms arrive, and no other term's holiday can be deleted meanwhile. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { crbs, type Session } from "@/lib/api/crbs";
import { HolidaysAdmin } from "./holidays-admin";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/holidays", useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

afterEach(() => vi.restoreAllMocks());

it("waits for the terms, then lists the current term's holidays only", async () => {
  let terms: (s: Session[]) => void = () => undefined;
  vi.spyOn(crbs.bookingAdmin, "sessions").mockReturnValue(new Promise<Session[]>((ok) => (terms = ok)));
  const list = vi.spyOn(crbs.holidays, "list").mockResolvedValue([{ id: 4, term_id: 7, name: "Bahar tatili", date_start: "2026-05-01", date_end: "2026-05-01" }] as Awaited<ReturnType<typeof crbs.holidays.list>>);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="tr">
        <HolidaysAdmin />
      </I18nProvider>
    </QueryClientProvider>,
  );
  await act(async () => new Promise((ok) => setTimeout(ok, 30)));
  expect(list).not.toHaveBeenCalled();
  expect(screen.queryByTestId("holiday-list")).toBeNull();
  // no term is open for booking yet (a fresh installation) and the current one is not the first of the list
  await act(async () =>
    terms([
      { term_id: 9, name: "2026-FINAL", is_selectable: false, is_current: false },
      { term_id: 7, name: "2026-BAHAR", is_selectable: false, is_current: true },
    ] as Session[]),
  );
  expect(await screen.findByRole("button", { name: "Bahar tatili sil" })).toBeTruthy();
  expect(list.mock.calls).toEqual([[7]]);
});
