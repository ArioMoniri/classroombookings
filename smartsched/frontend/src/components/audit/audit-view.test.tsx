/**
 * Flow-loop round 2, #43 (audit half): "Geri al" tells the admin at once that the undo worked, closes the confirm,
 * and puts the focus on the row once the list has been re-read, never on <body>. Before the fix the toast and the
 * close waited for every booking query to refetch (the bell, the grid, the dashboard…), so a slow one left the
 * admin on a disabled button with no answer.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const state = vi.hoisted(() => ({ toasts: [] as string[], lists: 0, undone: false, gate: null as null | (() => void), paged: false }));
vi.mock("sonner", () => ({ toast: { success: (text: string) => state.toasts.push(text), message: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/permissions", async (orig) => ({
  ...(await orig<typeof import("@/lib/permissions")>()),
  usePermissions: () => ({ perms: [], can: () => true, canAll: () => true, userId: 1, loading: false, departmentId: null }),
}));
vi.mock("@/components/audit/audit-daily", () => ({ AuditDaily: () => null }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  request: async (path: string, opts: { method?: string } = {}) => {
    if (path === "/audit" && !opts.method && state.paged) {
      state.lists += 1;
      return state.lists === 1 ? { items: [EVENT(false)], next_cursor: 82 } : { items: [{ ...EVENT(false), id: 81 }], next_cursor: null };
    }
    if (path === "/audit" && !opts.method) {
      state.lists += 1;
      // the second read (after the undo) waits until the test lets it through
      if (state.lists > 1) await new Promise<void>((r) => (state.gate = r));
      return { items: [EVENT(state.undone)], next_cursor: null };
    }
    if (path === "/audit/82/undo" && opts.method === "POST") {
      state.undone = true;
      return { undone: 1, action: "booking.cancel", booking_ids: [6] };
    }
    if (path === "/users") return [];
    if (path === "/bookings/context") return { terms: [], room_groups: [], display: {}, date_patterns: {} };
    throw new Error(`unexpected ${opts.method ?? "GET"} ${path}`);
  },
}));

import { AuditView } from "./audit-view";

const EVENT = (undone: boolean) => ({
  id: 82,
  ts: "2026-12-23T12:21:00Z",
  actor_type: "user",
  actor_id: 1,
  actor_label: "Administrator",
  action: "booking.cancel",
  entity_type: "booking",
  entity_id: "6",
  before: { status: "BOOKED" },
  after: { status: "CANCELLED" },
  reason: "Oda bakımda",
  reversible: true,
  undone,
  refs: {},
});

describe("audit undo · flow-loop round 2 (#43)", () => {
  beforeEach(() => {
    state.toasts = [];
    state.lists = 0;
    state.undone = false;
    state.gate = null;
    state.paged = false;
  });

  it("a toast and the close come with the 200; the focus goes to the row after the list is re-read", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider initialLocale="tr">
          <AuditView />
        </I18nProvider>
      </QueryClientProvider>,
    );
    await user.click(await screen.findByTestId("audit-undo-82"));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Geri al" }));
    // the undo answered; the list refetch is still pending (state.gate holds it)
    await waitFor(() => expect(state.toasts).toHaveLength(1));
    expect(state.toasts[0]).toBe("Geri alındı: rezervasyon #6");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(state.gate).not.toBeNull();
    state.gate!();
    const row = screen.getByTestId("audit-event-82");
    await waitFor(() => expect(within(row).queryByTestId("audit-undo-82")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(row), { timeout: 2000 });
  });

  it("phones: the rule that hides the lead still finds it, so the first event starts high", async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider initialLocale="tr">
          <AuditView />
        </I18nProvider>
      </QueryClientProvider>,
    );
    const head = (await screen.findByRole("heading", { level: 1 })).closest("header")!;
    expect(head.className).toContain("max-sm:[&_[data-slot=page-lead]]:hidden");
    expect(head.querySelector("[data-slot=page-lead]")).toHaveTextContent(/\S/);
  });

  it("motion audit re-run: the last page takes 'Daha fazla' away and the first new row has the focus", async () => {
    state.paged = true;
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider initialLocale="tr">
          <AuditView />
        </I18nProvider>
      </QueryClientProvider>,
    );
    await userEvent.setup().click(await screen.findByTestId("audit-more"));
    const row = await screen.findByTestId("audit-event-81");
    expect(screen.queryByTestId("audit-more")).toBeNull();
    await waitFor(() => expect(row).toContainElement(document.activeElement as HTMLElement));
  });
});
