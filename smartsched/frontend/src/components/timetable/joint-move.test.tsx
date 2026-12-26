/**
 * Roadmap "Move together": one lesson listed once per programme (same course, room and time) is one move. The check
 * counts every group, the dialog names the others and can leave them behind, and the undo is one entry.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { calKeys, type CalendarIndex } from "@/lib/api/calendar";
import { I18nProvider } from "@/lib/i18n/provider";
import { assignment, fixtureIndex } from "@/test/fixtures/calendar-index";
import { checkMove, jointPartners } from "./model/check";
import { buildModel } from "./model/index-model";
import { useUndoStore } from "./model/undo-store";
import { MoveDialog } from "./move-dialog";
import { useCalendarActions } from "./use-calendar-actions";

function jointIndex(size = 20): CalendarIndex {
  const idx = fixtureIndex([
    assignment({ id: 21, label: "BME 419 §1", day: 3, sp: 7, ep: 9, rooms: [1], size, prog: "Elektrik Mühendisliği", prog_id: 2, year: 3, instr: ["Ayşe Kaya"], instr_ids: [10], joint: [1] }),
    assignment({ id: 22, label: "EEE 301 §1", day: 5, sp: 3, ep: 4, rooms: [2], prog_id: 2, year: 3 }),
  ]);
  idx.assignments[0] = { ...idx.assignments[0], joint: [21] };
  return idx;
}
const wrap = (qc: QueryClient) =>
  function Wrap({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={qc}><I18nProvider initialLocale="tr">{children}</I18nProvider></QueryClientProvider>;
  };

afterEach(() => vi.unstubAllGlobals());

describe("the live check of a joint lecture", () => {
  const model = buildModel(jointIndex());
  const ev = model.eventByAid.get(1)![0];

  it("never clashes with its own partner, and clashes with the partner's cohort", () => {
    expect(jointPartners(model, ev).map((e) => e.a.id)).toEqual([21]);
    expect(checkMove(model, ev, { room: 4, day: 3, sp: 7, ep: 9 }).ok).toBe(true);
    expect(checkMove(model, ev, { room: 4, day: 5, sp: 3, ep: 5 }).hard.map((h) => h.code)).toEqual(["cohort"]);
  });
  it("left behind, the partner holds the instructor at the old time", () => {
    expect(checkMove(model, ev, { room: 4, day: 3, sp: 7, ep: 9 }, undefined, true).hard.map((h) => h.code)).toEqual(["instructor"]);
  });
  it("adds up the seats of every group", () => {
    const big = buildModel(jointIndex(40));
    const issue = checkMove(big, big.eventByAid.get(1)![0], { room: 4, day: 5, sp: 7, ep: 9 }).soft.find((s) => s.code === "capacity");
    expect(issue?.text.en).toContain("142 students");
  });
});

describe("the move dialog", () => {
  it("names the other group, moves it along by default and can leave it", async () => {
    const seen: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes("move-preview")) seen.push(JSON.parse(String(init?.body)).together);
      const body = String(url).includes("move-preview")
        ? { ok: true, applied: false, dry_run: true, items: [], ok_count: 1, conflict_count: 0, assignments: [], undo: { snapshots: [], delete_ids: [] } }
        : { run_id: 42, day: 5, start_period: 7, end_period: 9, weeks: [], size: 122, rooms: [] };
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    const model = buildModel(jointIndex());
    const onConfirm = vi.fn(async () => true);
    render(<MoveDialog model={model} ev={model.eventByAid.get(1)![0]} week={3} open onOpenChange={() => undefined} onConfirm={onConfirm} initialTarget={{ room: 4, day: 5, sp: 7 }} />, { wrapper: wrap(new QueryClient()) });
    const box = await screen.findByRole("checkbox", { name: /Ortak ders birlikte taşınsın: BME 419 §1 \(Elektrik Mühendisliği\)/ });
    expect(box).toBeChecked();
    await waitFor(() => expect(seen).toContain(true));
    await userEvent.click(box);
    await waitFor(() => expect(seen).toContain(false));
    await userEvent.click(screen.getByTestId("move-confirm"));
    expect(onConfirm).toHaveBeenCalledWith({ room: 4, day: 5, sp: 7, ep: 9 }, expect.objectContaining({ alone: true }));
  });
});

describe("one action, one undo", () => {
  it("moves both rows in the cached index and restores both with one undo entry", async () => {
    const idx = jointIndex();
    const snap = (id: number) => ({ id, day: 3, start_period: 7, end_period: 9, room_ids: [1], week: null, weeks: idx.assignments[0].weeks, is_locked: false, origin: "SOLVER" });
    const item = (aid: number) => ({ aid, label: "BME 419 §1", ok: true, hard: [], soft: [], day: 5, start_period: 7, end_period: 9, room_ids: [4], room_codes: ["C 201"], weeks: [], moved_ids: [aid], split_ids: [] });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const moved = idx.assignments.filter((a) => [1, 21].includes(a.id)).map((a) => ({ ...a, day: 5, rooms: [4] }));
      const body = String(url).includes("restore")
        ? { restored: [1, 21], deleted: [] }
        : { ok: true, applied: true, dry_run: false, items: [item(1), item(21)], ok_count: 2, conflict_count: 0, assignments: moved, undo: { snapshots: [snap(1), snap(21)], delete_ids: [] } };
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    const qc = new QueryClient();
    qc.setQueryData(calKeys.index(42), idx);
    useUndoStore.getState().clear();
    const announce = vi.fn();
    const { result } = renderHook(() => useCalendarActions(42, { announce }), { wrapper: wrap(qc) });
    const days = () => qc.getQueryData<CalendarIndex>(calKeys.index(42))!.assignments.filter((a) => [1, 21].includes(a.id)).map((a) => a.day);
    await act(async () => void (await result.current.move([{ aid: 1, day: 5, room_ids: [4], together: true }], "BME 419 §1", "C 201")));
    expect(days()).toEqual([5, 5]);
    expect(useUndoStore.getState().past).toHaveLength(1);
    expect(announce).toHaveBeenCalledWith("BME 419 §1 → C 201 taşındı, ortak dersin diğer 1 grubu da birlikte");
    await act(async () => void (await result.current.undo()));
    expect(days()).toEqual([3, 3]);
  });
});
