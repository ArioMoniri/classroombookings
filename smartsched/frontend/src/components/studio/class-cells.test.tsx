import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClassRow } from "@/lib/api/studio-schemas";
import { I18nProvider } from "@/lib/i18n/provider";
import { DayTimeCell, PinCell, RoomsCell, StudentsCell } from "./class-cells";

let role = "PLANNER";
vi.mock("@/lib/api/hooks", async (orig) => ({ ...(await orig<typeof import("@/lib/api/hooks")>()), useMe: () => ({ data: { role } }) }));

const row = {
  id: 42,
  course_code: "ING 302",
  section_label: "1",
  enrolment: 102,
  changed_fields: [],
  mode: "F2F",
  day: 1,
  days: [1],
  start_period: 3,
  end_period: 5,
  weeks: [],
  requested_room_ids: [],
  requested_room_codes: [],
  requested_building: null,
  requested_tags: [],
  definitive_room_ids: [],
  status: "PENDING",
} as unknown as ClassRow;

const rooms = [
  { id: 1, display_name: "A 203", capacity: 120, is_bookable: true },
  { id: 2, display_name: "B 201", capacity: 30, is_bookable: true },
  { id: 3, display_name: "C 105", capacity: 60, is_bookable: true },
  { id: 4, display_name: "D 1", capacity: 500, is_bookable: false },
];

function wrap(ui: React.ReactNode, locale: "tr" | "en" = "tr") {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </QueryClientProvider>,
  );
}
const frames = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

beforeEach(() => {
  role = "PLANNER";
});

describe("StudentsCell focus after the inline edit (#74)", () => {
  it("Enter saves and focus returns to the cell instead of <body>", async () => {
    const onSave = vi.fn();
    wrap(<StudentsCell row={row} onSave={onSave} />);
    await userEvent.click(screen.getByTestId("students-cell"));
    const input = screen.getByTestId("students-input");
    await userEvent.clear(input);
    await userEvent.type(input, "104{Enter}");
    expect(onSave).toHaveBeenCalledWith({ enrolment: 104 });
    await frames();
    expect(document.activeElement).toBe(screen.getByTestId("students-cell"));
  });

  it("Tab away saves and leaves focus where the user moved it", async () => {
    const onSave = vi.fn();
    wrap(
      <>
        <StudentsCell row={row} onSave={onSave} />
        <button type="button" data-testid="after">after</button>
      </>,
    );
    await userEvent.click(screen.getByTestId("students-cell"));
    await userEvent.type(screen.getByTestId("students-input"), "5");
    await userEvent.tab();
    expect(onSave).toHaveBeenCalledWith({ enrolment: 1025 });
    await frames();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(screen.getByTestId("after"));
  });
});

describe("PinCell says why small rooms are missing (#76)", () => {
  it("names the headcount and the largest hidden room; planners get no toggle", async () => {
    wrap(<PinCell row={row} pin={undefined} roomCode={(id) => `R${id}`} rooms={rooms} onPin={vi.fn()} onUnpin={vi.fn()} open />);
    const note = await screen.findByTestId("pin-small-hidden");
    expect(note).toHaveTextContent("102 öğrenci");
    expect(note).toHaveTextContent("C 105 · 60");
    expect(screen.queryByTestId("pin-show-small")).toBeNull();
    const options = screen.getAllByRole("option").map((o) => o.textContent);
    expect(options).toContain("A 203 · 120");
    expect(options.some((o) => o?.startsWith("B 201"))).toBe(false);
  });

  it("administrators can show the small rooms anyway", async () => {
    role = "ADMIN";
    wrap(<PinCell row={row} pin={undefined} roomCode={(id) => `R${id}`} rooms={rooms} onPin={vi.fn()} onUnpin={vi.fn()} open />);
    const toggle = await screen.findByTestId("pin-show-small");
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    const options = screen.getAllByRole("option").map((o) => o.textContent);
    expect(options.some((o) => o?.startsWith("B 201"))).toBe(true);
    expect(options.some((o) => o?.startsWith("D 1"))).toBe(false); // not bookable stays out
  });

  it("a room that is too small is pinned only with a written reason, which travels with the pin", async () => {
    role = "ADMIN";
    const onPin = vi.fn();
    wrap(<PinCell row={row} pin={undefined} roomCode={(id) => `R${id}`} rooms={rooms} onPin={onPin} onUnpin={vi.fn()} open />);
    await userEvent.click(await screen.findByTestId("pin-show-small"));
    await userEvent.selectOptions(screen.getByRole("combobox"), "2");
    expect(screen.getByTestId("pin-room")).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Derslik küçük. Neden yine de bu derslik?"), " Yarısı uzaktan ");
    await userEvent.click(screen.getByTestId("pin-room"));
    expect(onPin).toHaveBeenCalledWith({ event_id: 42, room_ids: [2], day: null, start_period: null, reason: "Yarısı uzaktan" });
    // a room that fits asks for nothing and carries no reason
    await userEvent.selectOptions(screen.getByRole("combobox"), "1");
    expect(screen.queryByTestId("pin-reason")).toBeNull();
    await userEvent.click(screen.getByTestId("pin-room"));
    expect(onPin).toHaveBeenLastCalledWith({ event_id: 42, room_ids: [1], day: null, start_period: null });
  });

  it("no line when every bookable room fits", () => {
    wrap(<PinCell row={{ ...row, enrolment: 10 } as ClassRow} pin={undefined} roomCode={(id) => `R${id}`} rooms={rooms} onPin={vi.fn()} onUnpin={vi.fn()} open />);
    expect(screen.queryByTestId("pin-small-hidden")).toBeNull();
  });
});

describe("DayTimeCell without a start time (roadmap: duration-only classes)", () => {
  it("asks the solver for a slot of the class's length, and shows it", async () => {
    const onSave = vi.fn();
    const { unmount } = wrap(<DayTimeCell row={{ ...row, duration_periods: null, flexible_day: false }} onSave={onSave} />, "en");
    await userEvent.click(screen.getByRole("button", { name: /P3–P5/ }));
    await userEvent.click(await screen.findByTestId("any-time"));
    expect(screen.getByTestId("class-length")).toHaveValue("3"); // P3-P5 is three periods
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({ day: 1, start_period: null, end_period: null, duration_periods: 3, flexible_day: false });
    unmount();
    wrap(<DayTimeCell row={{ ...row, start_period: null, end_period: null, duration_periods: 3, flexible_day: false }} onSave={onSave} />, "en");
    expect(screen.getByText(/Any time, 3 periods/)).toBeInTheDocument();
  });
});

describe("RoomsCell: what the room must have", () => {
  const needs = [
    { tag: "SOFTWARE:JASP", label: "Yazılım: JASP", category: "lab", rooms: 2 },
    { tag: "GROUND_FLOOR", label: "Giriş katı", category: "accessibility", rooms: 0 },
  ];
  it("shows the needs by name and saves a change together with the tags it does not list", async () => {
    const onSave = vi.fn();
    wrap(<RoomsCell row={{ ...row, requested_tags: ["LAB", "GROUND_FLOOR"] } as ClassRow} needs={needs} onSave={onSave} />);
    const cell = screen.getByRole("button", { name: /Giriş katı/ });
    await userEvent.click(cell);
    const jasp = await screen.findByRole("checkbox", { name: /Yazılım: JASP/ });
    expect(screen.getByRole("checkbox", { name: /Giriş katı/ })).toBeChecked();
    await userEvent.click(jasp);
    await userEvent.keyboard("{Escape}");
    expect(onSave).toHaveBeenCalledWith({ requested_tags: ["LAB", "GROUND_FLOOR", "SOFTWARE:JASP"] });
  });
  it("closing without a change saves nothing; without a catalogue the list is not shown", async () => {
    const onSave = vi.fn();
    wrap(<RoomsCell row={row} onSave={onSave} />);
    await userEvent.click(screen.getByRole("button"));
    expect(screen.queryByTestId("room-needs")).toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(onSave).not.toHaveBeenCalled();
  });
});
