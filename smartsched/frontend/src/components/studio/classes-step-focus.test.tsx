/**
 * #74, reopened in round 7 (FL-R7-ADM-007): the focus after an inline edit of the class list. `class-cells.test.tsx`
 * renders one cell alone, where nothing happens after the save. Here the whole step runs on the query cache with the
 * real `useClassEdit`: the saved row replaces the old one, the columns are built anew, and the server's answer does it
 * once more. The cells may not be mounted again by that, or the focused button is gone.
 */
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sk } from "@/lib/api/studio-hooks";
import { I18nProvider } from "@/lib/i18n/provider";

const server = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], bulkEdit: vi.fn(), revert: vi.fn() }));
const SAVE_MS = 80;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/generate", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/api/hooks", async (orig) => ({ ...(await orig<typeof import("@/lib/api/hooks")>()), useMe: () => ({ data: { role: "PLANNER" } }) }));
vi.mock("@/lib/api/wave1", async (orig) => ({ ...(await orig<typeof import("@/lib/api/wave1")>()), useRoomNeeds: () => ({ data: [] }) }));
vi.mock("@/lib/api/endpoints", async (orig) => {
  const real = await orig<typeof import("@/lib/api/endpoints")>();
  return { ...real, api: { ...real.api, studio: { ...real.api.studio, bulkEdit: server.bulkEdit, revert: server.revert } } };
});
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({ getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, key: index, start: index * 44, end: (index + 1) * 44 })), getTotalSize: () => count * 44, measureElement: () => undefined, scrollToIndex: () => undefined }),
}));
const fixed = vi.hoisted(() => ({
  rowState: { excluded: new Set(), pinned: new Set() }, dispatch: () => undefined, record: () => undefined, store: { getState: () => ({ record: () => undefined, touch: () => undefined }) },
  local: { pins: [], excluded: [] }, rooms: [], sentence: { roomCode: (id: number) => `#${id}` }, rules: { rules: [] }, meta: undefined, refresh: () => undefined, kind: "COURSE", termWeeks: [], termId: 1,
}));
vi.mock("./studio-context", () => ({
  useStudio: () => ({ ...fixed, classesLoading: false, classesError: null, classes: useQuery<{ items: never[] }>({ queryKey: sk.classes(1, "COURSE"), enabled: false }).data?.items }),
}));

import { ClassesStep } from "./classes-step";

const row = (id: number, enrolment: number) => ({
  id, kind: "COURSE", course_code: `ING 30${id}`, course_name: "", section_label: "1", program_name: "", faculty_name: "", class_year: 2, class_years: [], faculty_id: null, program_id: null, day: 2, days: [2], start_period: 3, end_period: 4, time_label: "10:10-11:50",
  weeks: [1, 2], enrolment, mode: "F2F", needs_room: true, requested_room_ids: [], requested_room_codes: [], requested_building: null, requested_tags: [], definitive_room_ids: [], definitive_room_codes: [], status: "PARSED", schedulable: true, changed_fields: [] as Record<string, unknown>[], rule_ids: [],
});

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }));
  server.rows = [row(1, 100), row(2, 60)];
  server.bulkEdit.mockImplementation(async ({ items }: { items: { id: number; patch: { enrolment: number } }[] }) => {
    await wait(SAVE_MS);
    const [it] = items;
    server.rows = server.rows.map((r) => (r.id === it!.id ? { ...r, ...it!.patch, changed_fields: [{ field: "enrolment", imported: r.enrolment, current: it!.patch.enrolment }] } : r));
    return { rows: server.rows.filter((r) => r.id === it!.id), results: [{ id: it!.id, ok: true, errors: [], warnings: [] }] };
  });
  server.revert.mockImplementation(async (_kind: string, id: number) => {
    await wait(SAVE_MS);
    server.rows = server.rows.map((r) => (r.id === id ? row(id, id === 1 ? 100 : 60) : r));
    return server.rows.find((r) => r.id === id);
  });
  const qc = new QueryClient();
  qc.setQueryData(sk.classes(1, "COURSE"), { items: server.rows, total: 2 });
  render(
    <QueryClientProvider client={qc}>
      <I18nProvider initialLocale="tr">
        <ClassesStep onMakeRule={vi.fn()} />
      </I18nProvider>
    </QueryClientProvider>,
  );
});

const cell = (id: number) => document.getElementById(`students-cell-${id}`)!;
const edit = async (id: number, value: string, end: string) => {
  cell(id).focus();
  await userEvent.keyboard("{Enter}");
  await userEvent.clear(await screen.findByTestId("students-input"));
  await userEvent.keyboard(`${value}${end}`);
};
const saved = async () => {
  await screen.findByTestId("revert-field");
  await wait(SAVE_MS + 100);
};

describe("focus in the class list after an inline edit (#74)", () => {
  it("Enter: the edited cell, also once the server's row is in", async () => {
    await edit(1, "102", "{Enter}");
    await waitFor(() => expect(document.activeElement).toBe(cell(1)));
    await saved();
    expect(cell(1)).toHaveTextContent("102");
    expect(document.activeElement).toBe(cell(1));
  });

  it("Enter and Escape: never on <body> in between", async () => {
    const lost: boolean[] = [];
    const watch = new MutationObserver(() => lost.push(document.activeElement === document.body));
    watch.observe(document.body, { childList: true, subtree: true });
    await edit(1, "102", "{Enter}");
    expect(document.activeElement).toBe(cell(1));
    await saved();
    await edit(1, "7", "{Escape}");
    expect(document.activeElement).toBe(cell(1));
    expect(cell(1)).toHaveTextContent("102");
    watch.disconnect();
    expect(lost).not.toContain(true);
  });

  it("the Enter that saves does not press the button that takes the focus (it opened the cell again)", async () => {
    cell(1).focus();
    await userEvent.keyboard("{Enter}");
    // false: the default action, the click on the focused button, is prevented
    expect(fireEvent.keyDown(await screen.findByTestId("students-input"), { key: "Enter" })).toBe(false);
    expect(document.activeElement).toBe(cell(1));
  });

  it("Tab: the control the user moved to keeps the focus", async () => {
    await edit(1, "102", "{Tab}");
    const next = document.activeElement;
    expect(next).toBe(within(document.querySelector<HTMLElement>('[data-class-id="1"]')!).getByRole("combobox"));
    await saved();
    expect(document.activeElement).toBe(next);
  });

  it("↺: the cell whose value went back", async () => {
    await edit(1, "102", "{Enter}");
    await saved();
    screen.getByTestId("revert-field").focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByTestId("revert-field")).toBeNull());
    expect(document.activeElement).toBe(cell(1));
  });

  it("selecting a class keeps the focus on its checkbox", async () => {
    const box = within(document.querySelector<HTMLElement>('[data-class-id="2"]')!).getAllByRole("checkbox")[0]!;
    box.focus();
    await userEvent.keyboard(" ");
    await screen.findByTestId("bulk-bar");
    expect(document.activeElement).toBe(box);
  });

  it("the p key opens the pin of its row, and Escape returns to the row", async () => {
    document.querySelector<HTMLElement>('[data-class-id="1"]')!.focus();
    await userEvent.keyboard("p");
    await screen.findByTestId("pin-room");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("pin-room")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector('[data-class-id="1"]')));
  });

  it("the change list: the next line's button, and the title after the last one", async () => {
    await edit(1, "102", "{Enter}");
    await saved();
    await edit(2, "61", "{Enter}");
    await waitFor(() => expect(screen.getAllByTestId("revert-field")).toHaveLength(2));
    await wait(SAVE_MS + 100);
    await userEvent.click(screen.getByTestId("review-changes"));
    const [first, second] = await screen.findAllByTestId("change-revert");
    first!.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.getAllByTestId("change-revert")).toHaveLength(1));
    await wait(100);
    expect(document.activeElement).toBe(second);
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByTestId("change-revert")).toBeNull());
    await waitFor(() => expect(document.activeElement?.id).toBe("changes-title"));
  });
});
