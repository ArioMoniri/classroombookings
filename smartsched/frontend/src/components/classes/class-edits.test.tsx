import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ClassEdit } from "@/lib/api/classes";
import { I18nProvider } from "@/lib/i18n/provider";

const { restore, updateMeeting } = vi.hoisted(() => ({ restore: vi.fn(), updateMeeting: vi.fn() }));
vi.mock("@/lib/api/calendar", async (orig) => {
  const m = await orig<typeof import("@/lib/api/calendar")>();
  return { ...m, calendarApi: { ...m.calendarApi, restore } };
});
vi.mock("@/lib/api/endpoints", async (orig) => {
  const m = await orig<typeof import("@/lib/api/endpoints")>();
  return { ...m, api: { ...m.api, requests: { ...m.api.requests, updateMeeting } } };
});
vi.mock("@/lib/api/hooks", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/hooks")>()),
  useRooms: () => ({
    data: [
      { id: 1, display_name: "A 101", capacity: 40, is_bookable: true },
      { id: 2, display_name: "A 102", capacity: 120, is_bookable: true },
    ],
  }),
}));

import { ClassEdits } from "./class-edits";
import { PreferredRoomsField } from "./preferred-rooms-field";

const wrap = (ui: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="en">{ui}</I18nProvider>
    </QueryClientProvider>,
  );

const token = { snapshots: [{ id: 9, day: 1, start_period: 1, end_period: 2, room_ids: [1], week: null, weeks: [1, 2], is_locked: false, origin: "SOLVER" }], delete_ids: [] };
const moved = ClassEdit.parse({
  event_id: 3,
  at: "2027-03-01T09:00:00Z",
  by: "Planner A",
  kind: "move",
  from: { day: 1, start_period: 1, end_period: 2, room_codes: ["A 101"], weeks: [1, 2] },
  to: { day: 2, start_period: 3, end_period: 4, room_codes: ["A 102"], weeks: [1, 2] },
  undo: token,
});
const size = ClassEdit.parse({ event_id: 2, at: "2027-02-01T09:00:00Z", kind: "request", field: "enrolment", from_text: "30", to_text: "45", undo_request: { enrolment: 30 } });
const old = ClassEdit.parse({ event_id: 1, at: "2027-01-01T09:00:00Z", kind: "lock" });

beforeEach(() => {
  restore.mockReset().mockResolvedValue({ restored: [9], deleted: [] });
  updateMeeting.mockReset().mockResolvedValue({});
});

describe("history entries", () => {
  it("each entry says who changed what; its Undo sends back exactly the state before it", async () => {
    const user = userEvent.setup();
    wrap(<ClassEdits edits={[moved, size, old]} runId={5} requestId={42} />);
    const items = within(screen.getByTestId("class-edits")).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent(/A 101 Mon.*→ A 102 Tue/);
    expect(items[0]).toHaveTextContent("Planner A");
    expect(items[1]).toHaveTextContent("Students: 30 → 45");
    // changed again since: history only
    expect(within(items[2]).queryByRole("button")).toBeNull();
    await user.click(within(items[0]).getByRole("button"));
    await waitFor(() => expect(restore).toHaveBeenCalledWith(5, token));
    await user.click(within(items[1]).getByRole("button"));
    await waitFor(() => expect(updateMeeting).toHaveBeenCalledWith(42, { enrolment: 30 }));
  });

  it("a read-only viewer gets no Undo", () => {
    wrap(<ClassEdits edits={[moved]} runId={5} requestId={42} readOnly />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("preferred rooms", () => {
  it("adds in order of preference, removes, and says when a room is too small", async () => {
    const user = userEvent.setup();
    wrap(<PreferredRoomsField requestId={42} value={[2]} codes={["A 102"]} size={60} />);
    const add = screen.getByLabelText("Preferred rooms");
    expect(within(add).getByRole("option", { name: /A 101/ })).toHaveTextContent("A 101 · 40 · Too small");
    await user.selectOptions(add, "1");
    await waitFor(() => expect(updateMeeting).toHaveBeenCalledWith(42, { requested_room_ids: [2, 1] }));
    await user.click(await screen.findByRole("button", { name: "Remove A 102 from the preferences" }));
    await waitFor(() => expect(updateMeeting).toHaveBeenLastCalledWith(42, { requested_room_ids: [1] }));
  });

  it("a refused change puts the list back and shows the reason", async () => {
    const user = userEvent.setup();
    updateMeeting.mockRejectedValue(new Error("no"));
    wrap(<PreferredRoomsField requestId={42} value={[2]} codes={["A 102"]} size={60} />);
    await user.click(screen.getByRole("button", { name: "Remove A 102 from the preferences" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove A 102 from the preferences" })).toBeInTheDocument();
  });
});
