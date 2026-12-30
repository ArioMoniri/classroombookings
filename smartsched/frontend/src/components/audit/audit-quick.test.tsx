/** The audit list's quick filters: "Bugün" and "Talepler ve kararlar" apply at once, combine, and switch off again. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { istanbulToday } from "./audit-daily-model";

const state = vi.hoisted(() => ({ queries: [] as Record<string, unknown>[], phone: false }));
vi.mock("@/components/bookings/use-is-phone", () => ({ useIsPhone: () => state.phone }));
vi.mock("@/lib/permissions", async (orig) => ({
  ...(await orig<typeof import("@/lib/permissions")>()),
  usePermissions: () => ({ perms: [], can: () => true, canAll: () => true, userId: 1, loading: false, departmentId: null }),
}));
vi.mock("@/components/audit/audit-daily", () => ({ AuditDaily: () => null }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  request: async (path: string, opts: { query?: Record<string, unknown> } = {}) => {
    if (path === "/audit") {
      state.queries.push(Object.fromEntries(Object.entries(opts.query ?? {}).filter(([k, v]) => ["from", "to", "action"].includes(k) && v !== undefined)));
      return { items: [], next_cursor: null };
    }
    if (path === "/users/search") return { items: [], total: 0 };
    return { terms: [], room_groups: [], display: {}, date_patterns: {} };
  },
}));

import { AuditView } from "./audit-view";

beforeEach(() => {
  state.queries.length = 0;
  state.phone = false;
});
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr"><AuditView /></I18nProvider>
    </QueryClientProvider>,
  );

it("filters at once, keeps the other filter, and takes its own away on the second press", async () => {
  const user = userEvent.setup();
  show();
  const today = await screen.findByRole("button", { name: "Bugün" });
  const requests = screen.getByRole("button", { name: "Talepler ve kararlar" });
  const day = { from: istanbulToday(), to: istanbulToday() };
  await user.click(today);
  expect(today).toHaveAttribute("aria-pressed", "true");
  await waitFor(() => expect(state.queries.at(-1)).toEqual(day));
  await user.click(requests);
  await waitFor(() => expect(state.queries.at(-1)).toEqual({ ...day, action: "approval." }));
  await user.click(today);
  expect(today).toHaveAttribute("aria-pressed", "false");
  await waitFor(() => expect(state.queries.at(-1)).toEqual({ action: "approval." }));
});

it("on a phone the quick filters sit in the filters sheet, not above the list, and keep fields not applied yet", async () => {
  state.phone = true;
  const user = userEvent.setup();
  show();
  expect(screen.getByTestId("audit-quick")).toHaveClass("max-sm:hidden");
  await user.click(screen.getByTestId("audit-filters-open"));
  const sheet = within(await screen.findByTestId("audit-filters-sheet"));
  await user.type(sheet.getByTestId("audit-entity-id"), "42");
  await user.click(within(sheet.getByTestId("audit-quick-sheet")).getByRole("button", { name: "Bugün" }));
  await waitFor(() => expect(state.queries.at(-1)).toEqual({ from: istanbulToday(), to: istanbulToday() }));
  expect(sheet.getByTestId("audit-entity-id")).toHaveValue("42");
});
