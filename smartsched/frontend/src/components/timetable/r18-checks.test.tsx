/**
 * Round 18/19 of the test flows: the check of a move is about the whole class (#396 FL-R18-ADM-001), it is said once
 * (#398 FL-R18-ADM-003), an old answer is never shown for a new choice, and the toast names what changed (FL-R19-ADM-002).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalendarIndex } from "@/lib/api/calendar";
import { I18nProvider } from "@/lib/i18n/provider";
import { translate, type MessageKey } from "@/lib/i18n";
import { assignment, fixtureIndex } from "@/test/fixtures/calendar-index";
import { checkMove } from "./model/check";
import { buildModel } from "./model/index-model";
import { runOptionLabel } from "./model/run-label";
import { capacityIssue, MoveDialog, movedRow, moveTargetText } from "./move-dialog";

const t = (k: MessageKey, v?: Record<string, string | number>) => translate("tr", k, v);
/** 90 students in A 101 (58) + C 202 (72), Monday P3-P4 */
const TWO = assignment({ id: 30, label: "ING 301 §1", day: 1, sp: 3, ep: 4, rooms: [2, 5], size: 90, year: 3 });
const model = buildModel(fixtureIndex([TWO]));
const ev = model.eventByAid.get(30)!.find((e) => e.room === 2)!;

const exams = (rows: Partial<CalendarIndex["assignments"][number]>[]): CalendarIndex => {
  const idx = fixtureIndex();
  const base = { day: 1, sp: 3, ep: 4, rooms: [2], label: "FZT 264" };
  return { ...idx, run: { ...idx.run, kind: "EXAM" }, assignments: rows.map((r, i) => assignment({ id: 50 + i, ...base, ...r })) };
};

afterEach(() => vi.unstubAllGlobals());

describe("the live check of a class held in two rooms", () => {
  it("another day from either room: no word about the seats, both rooms are checked", () => {
    for (const room of [2, 5]) expect(checkMove(model, ev, { room, day: 5, sp: 3, ep: 4 })).toMatchObject({ ok: true, soft: [] });
    // C 202 is blocked on Wednesday P7-P9; the class was picked up in A 101
    expect(checkMove(model, ev, { room: 2, day: 3, sp: 7, ep: 7 }).hard.map((h) => h.code)).toEqual(["block"]);
  });
  it("another room takes the whole class", () => {
    expect(checkMove(model, ev, { room: 3, day: 5, sp: 3, ep: 4 }).soft.find((s) => s.code === "capacity")?.text.tr).toBe("A 104: 41 koltuk, bu ders 90 öğrenci");
  });
  it("a cell of an imported exam counts the seats of the cells that stay, and shares a room by its seats", () => {
    // 64 students in A 101 (30) + C 202 (35), a row per room; a second exam of 5 sits in A 104 (41)
    const board = buildModel(exams([{ ex: 1, size: 64, rooms: [2] }, { ex: 1, size: 64, rooms: [5] }, { ex: 2, size: 5, rooms: [3], label: "MAT 101", year: 1 }]));
    const cell = board.eventByAid.get(50)![0];
    const res = checkMove(board, cell, { room: 3, day: 1, sp: 3, ep: 4 });
    expect([res.hard, res.soft]).toEqual([[], []]);
  });
});

function show(e = ev, target = { room: 2, day: 5, sp: 3 }, fetcher: (url: string, body: Record<string, unknown>) => Promise<unknown>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => new Response(JSON.stringify(await fetcher(String(url), init?.body ? JSON.parse(String(init.body)) : {})), { status: 200, headers: { "Content-Type": "application/json" } })));
  const onConfirm = vi.fn(async () => true);
  const wrap = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}><I18nProvider initialLocale="tr">{children}</I18nProvider></QueryClientProvider>;
  render(<MoveDialog model={model} ev={e} week={3} open onOpenChange={() => undefined} onConfirm={onConfirm} initialTarget={target} />, { wrapper: wrap });
  return onConfirm;
}
const free = (rooms: { room_id: number; code: string; capacity: number; status: string }[], size = 90) => ({ run_id: 42, day: 5, start_period: 3, end_period: 4, weeks: [], size, rooms: rooms.map((r) => ({ building: "A", fit: null, reason: null, tags: [], ...r })) });
const answer = (ok: boolean, tr: string | null) => ({
  ok, applied: false, dry_run: true, ok_count: ok ? 1 : 0, conflict_count: ok ? 0 : 1, assignments: [], undo: { snapshots: [], delete_ids: [] },
  items: [{ aid: 30, moved_ids: [30], label: "ING 301 §1", day: 5, start_period: 3, end_period: 4, room_ids: [2], room_codes: ["A 101"], weeks: [3], ok, soft: [], hard: tr ? [{ code: "capacity", severity: "hard", text: { tr, en: tr } }] : [] }],
});

describe("the move dialog", () => {
  it("names both rooms and asks the server to keep them", async () => {
    const asked: Record<string, unknown>[] = [];
    show(ev, undefined, async (url, body) => (url.includes("move-preview") ? (asked.push(body), answer(true, null)) : free([{ room_id: 2, code: "A 101", capacity: 58, status: "too_small" }])));
    const dialog = await screen.findByTestId("move-dialog");
    expect(dialog).toHaveTextContent("A 101 + C 202 ·");
    await screen.findByTestId("move-server-ok");
    expect(asked[0]).toMatchObject({ room_ids: [2], keep_rooms: true });
    expect(dialog).not.toHaveTextContent("sığmaz");
    expect(screen.getByTestId("move-confirm")).toBeEnabled();
  });

  it("a new choice never stands under the answer for the last one", async () => {
    let release: (v: unknown) => void = () => undefined;
    let first = true;
    show(ev, undefined, async (url) => {
      if (!url.includes("move-preview")) return free([{ room_id: 4, code: "C 201", capacity: 126, status: "free" }]);
      if (first) return (first = false), answer(true, null);
      return new Promise((r) => (release = r));
    });
    await screen.findByTestId("move-server-ok");
    await userEvent.selectOptions(screen.getByTestId("move-day"), "4");
    expect(screen.queryByTestId("move-server-ok")).toBeNull();
    expect(screen.getByTestId("move-checking")).toHaveTextContent("Kontrol ediliyor…");
    expect(screen.getByTestId("move-confirm")).toBeDisabled();
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.filter(([u]) => String(u).includes("move-preview"))).toHaveLength(2));
    release(answer(false, "ENG 102 ile çakışıyor"));
    expect(await screen.findByText("ENG 102 ile çakışıyor")).toBeInTheDocument();
    expect(screen.getByTestId("move-confirm")).toBeDisabled();
  });

  it("another room: says that the class leaves both, and the seats stand there once", async () => {
    let release: (v: unknown) => void = () => undefined;
    show(ev, { room: 3, day: 5, sp: 3 }, async (url) => (url.includes("move-preview") ? new Promise((r) => (release = r)) : free([{ room_id: 3, code: "A 104", capacity: 41, status: "too_small" }])));
    expect(await screen.findByTestId("move-leaves-rooms")).toHaveTextContent("Ders A 101 + C 202 dersliklerinden çıkar, tamamı A 104 dersliğine geçer");
    const seats = () => [...screen.getByTestId("move-dialog").querySelectorAll("li")].map((x) => x.textContent).filter((x) => /öğrenci/.test(x ?? ""));
    await waitFor(() => expect(seats()).toEqual(["90 öğrenci 41 kişilik A 104'e sığmaz"]));
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).includes("move-preview"))).toBe(true));
    release(answer(false, "90 öğrenci 41 kişilik A 104'e sığmaz"));
    await waitFor(() => expect(screen.queryByTestId("move-checking")).toBeNull());
    expect(seats()).toEqual(["90 öğrenci 41 kişilik A 104'e sığmaz"]);
  });
});

describe("the words", () => {
  it("the suffix follows how the room's number is read", () => {
    const say = (code: string) => capacityIssue(200, { room_id: 1, code, capacity: 41, status: "too_small" } as never, false)?.text.tr;
    expect(say("A 107")).toBe("200 öğrenci 41 kişilik A 107'ye sığmaz");
    expect(say("A 106")).toBe("200 öğrenci 41 kişilik A 106'ya sığmaz");
    expect(say("A 103")).toBe("200 öğrenci 41 kişilik A 103'e sığmaz");
  });
  it("a move's toast names the day and the time when they change, and every room the class keeps", () => {
    const one = model.eventByAid.get(2)![0];
    const all = { scope: "all" as const, week: 3 };
    expect(moveTargetText(model, one, { room: 2, day: 6, sp: 8, ep: 9 }, all, t, "tr")).toMatch(/^A 101, Cmt \d\d:\d\d–\d\d:\d\d$/);
    expect(moveTargetText(model, one, { room: 4, day: 3, sp: 8, ep: 9 }, all, t, "tr")).toBe("C 201");
    expect(moveTargetText(model, ev, { room: 5, day: 5, sp: 3, ep: 4 }, { scope: "week", week: 3 }, t, "tr")).toMatch(/^A 101 \+ C 202, Cum [\d:–]+, 3\. hafta$/);
  });
  it("the run picker words the label of an imported board", () => {
    const run = { id: 4, kind: "EXAM", status: "FEASIBLE", horizon: "TERM", horizon_params: { weeks: [] }, label: "Grid import: final.xlsx" };
    expect(runOptionLabel(run, t, false).short).toBe("#4 · Tablo aktarımı: final.xlsx");
    expect(runOptionLabel(run, (k: MessageKey, v) => translate("en", k, v), false).short).toBe("#4 · Imported board: final.xlsx");
  });
});

describe("the class panel after a move of one week (FL-R19-ACA-002)", () => {
  const one = model.eventByAid.get(2)![0]; // ENG 102 §1 in A 101, every week
  const kept = { ...one.a, weeks: one.a.weeks.filter((w) => w !== 3) };
  const split = { ...one.a, id: 900, rooms: [5], weeks: [3] };
  const target = { room: 5, day: one.day, sp: one.sp };
  it("follows the moved week, not the row that kept the old room", () => {
    expect(movedRow([kept, split], one, target, { scope: "week", week: 3 })?.id).toBe(900);
  });
  it("stays where it is when the row itself moved, and never jumps to another class", () => {
    expect(movedRow([{ ...one.a, rooms: [5] }], one, target, { scope: "all", week: 3 })).toBeNull();
    expect(movedRow([kept, { ...split, mr: 1 }], one, target, { scope: "week", week: 3 })).toBeNull();
  });
});
