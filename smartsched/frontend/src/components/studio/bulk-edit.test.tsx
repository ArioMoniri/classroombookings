import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ClassRow } from "@/lib/api/studio-schemas";
import { I18nProvider } from "@/lib/i18n/provider";
import { BulkEdit } from "./bulk-edit";
import { pastePlan, patchFor, weeksLabel } from "./bulk-change";
import { WeeksCell } from "./class-cells";

const ctx = { termWeeks: [1, 2, 3, 4, 5, 6, 7, 8], buildings: ["A", "C"] };
const row = (id: number, enrolment: number) => ({ id, course_code: `ABC ${100 + id}`, section_label: "1", enrolment, weeks: [1, 2, 3], changed_fields: [] }) as unknown as ClassRow;
const rows = [row(1, 20), row(2, 60), row(3, 10)];
const rooms = [
  { id: 1, display_name: "A 101", capacity: 40, is_bookable: true },
  { id: 2, display_name: "A 102", capacity: 80, is_bookable: true },
];

const wrap = (ui: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="en">{ui}</I18nProvider>
    </QueryClientProvider>,
  );
const panel = (over: Partial<ComponentProps<typeof BulkEdit>> = {}) => {
  const p = { rows, rooms, context: ctx, open: true, onOpenChange: vi.fn(), pasted: null, onApply: vi.fn().mockResolvedValue(true), onPin: vi.fn(), ...over };
  wrap(<BulkEdit {...p} />);
  return p;
};

describe("a value for a field", () => {
  it("reads what planners type and refuses the rest", () => {
    expect(patchFor("students", "1.250", ctx)).toEqual({ enrolment: 1250 });
    expect(patchFor("students", "-3", ctx)).toBeNull();
    expect(patchFor("weeks", "1-3, 7", ctx)).toEqual({ weeks: [1, 2, 3, 7] });
    expect(patchFor("weeks", "7-9", ctx)).toBeNull(); // week 9 is not in the term
    expect(patchFor("building", "c blok", ctx)).toEqual({ requested_building: "C" });
    expect(patchFor("building", "Z", ctx)).toBeNull();
    expect([weeksLabel([1, 2, 3]), weeksLabel([1, 3]), weeksLabel([4]), weeksLabel([])]).toEqual(["1–3", "1,3", "4", "—"]);
  });

  it("a pasted column goes line by line to the classes; empty and unreadable lines change nothing", () => {
    const plan = pastePlan("45\tx\r\n\r\nmany\r\n", "students", rows, ctx);
    expect(plan.items.map((x) => [x.row.id, x.patch])).toEqual([[1, { enrolment: 45 }]]);
    expect(plan.bad).toEqual(["many"]);
    expect(plan.lines).toBe(3);
  });
});

describe("Change… in the selection bar", () => {
  it("shows a pasted column before it applies it, and says when the line count differs", async () => {
    const p = panel({ pasted: "25\n70\n" });
    expect(screen.getByTestId("bulk-plan")).toHaveTextContent("2 lines pasted, 3 classes selected.");
    expect(screen.getByTestId("bulk-plan")).toHaveTextContent("ABC 101 §1 → 25");
    await userEvent.click(screen.getByRole("button", { name: "Apply to 2 classes" }));
    expect(p.onApply).toHaveBeenCalledWith([expect.objectContaining({ row: rows[0], patch: { enrolment: 25 } }), expect.objectContaining({ row: rows[1], patch: { enrolment: 70 } })]);
    await waitFor(() => expect(p.onOpenChange).toHaveBeenCalledWith(false));
  });

  it("a pasted list of weeks opens on the weeks field", () => {
    panel({ pasted: "1-3\n4-8\n1-8" });
    expect(screen.getByLabelText("What to change")).toHaveValue("weeks");
  });

  it("sets the preferred building of every selected class", async () => {
    const p = panel();
    await userEvent.selectOptions(screen.getByLabelText("What to change"), "building");
    await userEvent.selectOptions(screen.getByLabelText("Preferred building"), "C");
    await userEvent.click(screen.getByTestId("bulk-apply"));
    expect(p.onApply).toHaveBeenCalledWith(rows.map((r) => ({ row: r, patch: { requested_building: "C" } })));
  });

  it("pins only to rooms that fit the largest class", async () => {
    const p = panel();
    await userEvent.selectOptions(screen.getByLabelText("What to change"), "pin");
    expect(screen.queryByRole("option", { name: /A 101/ })).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText(/always/i), "2");
    await userEvent.click(screen.getByTestId("bulk-apply"));
    expect(p.onPin).toHaveBeenCalledWith(2);
  });
});

describe("weeks of one class", () => {
  it("saves on Enter; a week outside the term is refused", async () => {
    const onSave = vi.fn();
    wrap(<WeeksCell row={rows[0]} termWeeks={ctx.termWeeks} onSave={onSave} />);
    await userEvent.click(screen.getByTestId("weeks-cell"));
    const input = await screen.findByTestId("weeks-input");
    await userEvent.clear(input);
    await userEvent.type(input, "12{Enter}");
    expect(onSave).not.toHaveBeenCalled();
    await userEvent.clear(input);
    await userEvent.type(input, "1-2, 6{Enter}");
    expect(onSave).toHaveBeenCalledWith({ weeks: [1, 2, 6] });
  });
});

describe("a room need for the selected classes", () => {
  it("joins what each class asks for already and leaves out the classes that have it", async () => {
    const asks = (r: ClassRow, tags: string[]) => ({ ...r, requested_tags: tags }) as ClassRow;
    const mine = [asks(rows[0], ["PC"]), asks(rows[1], ["SOFTWARE:JASP"]), asks(rows[2], [])];
    const p = panel({ rows: mine, needs: [{ tag: "SOFTWARE:JASP", label: "Yazılım: JASP", rooms: 1 }] });
    await userEvent.selectOptions(screen.getByLabelText("What to change"), "need");
    await userEvent.selectOptions(screen.getByTestId("bulk-need"), "SOFTWARE:JASP");
    await userEvent.click(screen.getByRole("button", { name: "Apply to 2 classes" }));
    expect(p.onApply).toHaveBeenCalledWith([
      { row: mine[0], patch: { requested_tags: ["PC", "SOFTWARE:JASP"] } },
      { row: mine[2], patch: { requested_tags: ["SOFTWARE:JASP"] } },
    ]);
  });
});
