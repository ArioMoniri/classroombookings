/** The class list by plan kind: an exam row must not carry the course editors (they write course meetings by id). */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const state = vi.hoisted(() => ({ kind: "EXAM", rows: [] as Record<string, unknown>[] }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/generate", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/api/hooks", async (orig) => ({ ...(await orig<typeof import("@/lib/api/hooks")>()), useMe: () => ({ data: { role: "PLANNER" } }) }));
vi.mock("@/lib/api/wave1", async (orig) => ({ ...(await orig<typeof import("@/lib/api/wave1")>()), useRoomNeeds: () => ({ data: [] }) }));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({ getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, key: index, start: index * 44, end: (index + 1) * 44 })), getTotalSize: () => count * 44, measureElement: () => undefined, scrollToIndex: () => undefined }),
}));
vi.mock("./studio-context", () => ({
  useStudio: () => ({
    classes: state.rows, classesLoading: false, classesError: null, rowState: { excluded: new Set(), pinned: new Set() }, dispatch: vi.fn(), store: { getState: () => ({ record: vi.fn(), touch: vi.fn() }) },
    local: { pins: [], excluded: [] }, rooms: [], sentence: { roomCode: (id: number) => `#${id}` }, rules: { rules: [] }, meta: undefined, refresh: vi.fn(), kind: state.kind, termWeeks: [], termId: 1,
  }),
}));

import { ClassesStep } from "./classes-step";

const row = (over: Record<string, unknown>) => ({
  id: 7, kind: state.kind, course_code: "PTL 252", course_name: "", section_label: "1", program_name: "", faculty_name: "", class_year: 2, class_years: [], faculty_id: null, program_id: null, day: 2, days: [2], start_period: 3, end_period: 4, time_label: "10:10-11:50",
  weeks: [], enrolment: 80, mode: null, needs_room: true, requested_room_ids: [], requested_room_codes: [], requested_building: null, requested_tags: [], definitive_room_ids: [], definitive_room_codes: [], status: "PARSED", schedulable: true, changed_fields: [], rule_ids: [], ...over,
});
function mount(onMakeRule = vi.fn()) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="en">
        <ClassesStep onMakeRule={onMakeRule} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return onMakeRule;
}
const heads = () => screen.getAllByRole("columnheader").map((h) => h.textContent);

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }));
});

describe("ClassesStep", () => {
  it("exams: date, rooms needed and venue request, and nothing that edits a course meeting", async () => {
    state.kind = "EXAM";
    state.rows = [row({ date: "2026-06-02", requested_room_count: 3, requested_venue_text: "A 101 / A 106 / A 107" })];
    mount();
    expect(heads()).toEqual(expect.arrayContaining(["Date", "Time", "Rooms needed", "Venue request"]));
    expect(heads()).not.toEqual(expect.arrayContaining(["Weeks"]));
    const r = screen.getByTestId("class-row");
    expect(r).toHaveTextContent("2 Jun 2026");
    expect(r).toHaveTextContent("A 101 / A 106 / A 107");
    expect(r.querySelector("[data-edit]")).toBeNull();
    await userEvent.click(within(r).getAllByRole("checkbox")[0]);
    expect(await screen.findByTestId("bulk-export")).toBeInTheDocument();
    expect(screen.queryByTestId("bulk-change")).toBeNull();
  });

  it("exams: a changed student or room count can go back to the exam list", () => {
    state.kind = "EXAM";
    state.rows = [row({ date: "2026-06-02", enrolment: 90, requested_room_count: 3, changed_fields: [{ field: "enrolment", imported: 60, current: 90 }, { field: "requested_room_count", imported: 2, current: 3 }] })];
    mount();
    expect(screen.getAllByTestId("revert-field")).toHaveLength(2);
    expect(screen.getByRole("button", { name: /Rooms needed/ })).toBeInTheDocument();
  });

  it("courses keep their editors, and the row menu makes a rule from that class", async () => {
    state.kind = "COURSE";
    state.rows = [row({ weeks: [1, 2], mode: "F2F" })];
    const onMakeRule = mount();
    expect(heads()).toContain("Weeks");
    expect(heads()).not.toContain("Venue request");
    expect(screen.getByTestId("students-cell")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("row-more"));
    expect(await screen.findAllByRole("menuitem")).toHaveLength(1); // nothing to undo: one action
    await userEvent.click(screen.getByTestId("row-make-rule"));
    await waitFor(() => expect(onMakeRule).toHaveBeenCalledWith([7]));
  });
});
