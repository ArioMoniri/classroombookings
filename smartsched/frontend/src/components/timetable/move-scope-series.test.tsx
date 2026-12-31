/**
 * Round-3 #67: on a board-import run every week is its own row, so the move dialog hid "Hangi haftalar" (the chip's
 * own mask had one week) and sent `scope: all`, which the server applies to the whole weekly series. The dialog now
 * derives the series the way the server does and opens on "Sadece N. hafta" for such a row.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assignment, fixtureIndex } from "@/test/fixtures/calendar-index";
import { I18nProvider } from "@/lib/i18n/provider";
import { translate, type MessageKey } from "@/lib/i18n";
import { MoveDialog, MovePopover, moveTargetText } from "./move-dialog";
import { buildModel, eventsOf } from "./model/index-model";

const index = fixtureIndex([
  assignment({ id: 1564, label: "PHAR 240 §1", day: 1, sp: 1, ep: 3, rooms: [6], weeks: [3], mr: 9001, origin: "GRID_IMPORT" }),
  assignment({ id: 1563, label: "PHAR 240 §1", day: 1, sp: 1, ep: 3, rooms: [6], weeks: [2], mr: 9001, origin: "GRID_IMPORT" }),
  assignment({ id: 1562, label: "PHAR 240 §1", day: 1, sp: 1, ep: 3, rooms: [6], weeks: [1], mr: 9001, origin: "GRID_IMPORT" }),
]);
index.rooms.push({ id: 6, code: "D106", name: "D 106", building: "D", capacity: 60, exam_capacity: 30, tags: [], bookable: true, photo_url: null });
const model = buildModel(index);
const ev = eventsOf(model, 3).find((e) => e.a.id === 1564)!;

function stubServer() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const body = String(url).includes("move-preview")
        ? { ok: true, applied: false, dry_run: true, items: [{ aid: 1564, label: "PHAR 240 §1", ok: true, hard: [], soft: [], day: 1, start_period: 1, end_period: 3, room_ids: [1], room_codes: ["A204"], weeks: [3], moved_ids: [1564], split_ids: [] }], ok_count: 1, conflict_count: 0, assignments: [], undo: null }
        : { run_id: 42, day: 1, start_period: 1, end_period: 3, weeks: [3], size: 50, rooms: [{ room_id: 1, code: "A204", building: "A", capacity: 156, tags: [], status: "free", fit: 0.3, reason: null, with_label: null }] };
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("move scope of a weekly series (#67)", () => {
  it("shows 'Hangi haftalar' for a one-week row of a 3-week series, opens on this week and sends scope: week", async () => {
    stubServer();
    const onConfirm = vi.fn(async () => true);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider initialLocale="tr">
          <MoveDialog model={model} ev={ev} week={3} open onOpenChange={() => undefined} onConfirm={onConfirm} initialTarget={{ room: 1, day: 1, sp: 1 }} />
        </I18nProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByTestId("move-scope-week")).toBeInTheDocument();
    expect(screen.getByTestId("move-scope-all")).toHaveTextContent("1–3");
    expect(screen.getByTestId("move-scope-week").querySelector("input")).toBeChecked();
    expect(screen.getByTestId("move-scope-week")).toHaveTextContent("Sadece 3. hafta");
    // #340: one week is a "Hafta"; it starts something only with "… tarihinden itibaren"
    expect(screen.getByLabelText("Hafta")).toBe(screen.getByTestId("move-from-week").querySelector("select") ?? screen.getByTestId("move-from-week"));
    await userEvent.click(screen.getByTestId("move-scope-from").querySelector("input")!);
    expect(screen.getByLabelText("Başlangıç haftası")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("move-scope-week").querySelector("input")!);
    await waitFor(() => expect(screen.getByTestId("move-confirm")).toBeEnabled());
    await userEvent.click(screen.getByTestId("move-confirm"));
    await waitFor(() => expect(onConfirm).toHaveBeenCalled());
    expect(onConfirm).toHaveBeenCalledWith({ room: 1, day: 1, sp: 1, ep: 3 }, { scope: "week", week: 3 });
    // the dry run was asked for this week only
    const calls = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls as [string, RequestInit][];
    const preview = calls.find(([u]) => String(u).includes("move-preview"));
    expect(preview && JSON.parse(String(preview[1].body))).toMatchObject({ scope: "week", week: 3 });
  });

  it("a solver row spanning the term still opens on 'Tüm haftalar' (F-10 S02)", async () => {
    stubServer();
    const solver = eventsOf(model, 3).find((e) => e.a.label === "BME 419 §1")!;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider initialLocale="tr">
          <MoveDialog model={model} ev={solver} week={3} open onOpenChange={() => undefined} onConfirm={vi.fn(async () => true)} />
        </I18nProvider>
      </QueryClientProvider>,
    );
    expect((await screen.findByTestId("move-scope-all")).querySelector("input")).toBeChecked();
    expect(screen.getByTestId("move-scope-all")).toHaveTextContent("1–14");
  });
});

describe("the toast's room names the weeks of a scoped move (desktop and phone)", () => {
  const t = (k: MessageKey, v?: Record<string, string | number>) => translate("tr", k, v);
  it("one week, from a week on, every week", () => {
    const ev = { a: model.events[0].a, day: 1, sp: 1, ep: 3 };
    const to = { room: 6, day: 1, sp: 1, ep: 3 };
    expect(moveTargetText(model, ev, to, { scope: "week", week: 3 }, t, "tr")).toBe("D 106, 3. hafta");
    expect(moveTargetText(model, ev, to, { scope: "from", week: 3 }, t, "tr")).toBe("D 106, 3. haftadan itibaren");
    expect(moveTargetText(model, ev, to, { scope: "all", week: 3 }, t, "tr")).toBe("D 106");
  });
});

describe("ADM-002: a drop onto a weekday with one holiday", () => {
  it("goes through for the whole term with the date named, and stops for the holiday's own week", async () => {
    const off = buildModel({ ...index, holidays: [{ date: "2026-02-19", week: 3, day: 4, name: "Kurucular Günü", kept: [] }] });
    const cls = eventsOf(off, 3).find((e) => e.a.label === "BME 419 §1")!;
    const onSave = vi.fn();
    render(
      <I18nProvider initialLocale="tr">
        <MovePopover model={off} week={3} onSave={onSave} onCancel={vi.fn()} pending={{ ev: cls, target: { room: 1, day: 4, sp: 7, ep: 9 }, extra: [], anchor: { x: 0, y: 0 }, soft: [] }} />
      </I18nProvider>,
    );
    const save = document.querySelector<HTMLButtonElement>("[data-autofocus]")!;
    expect(screen.getByTestId("move-popover")).toHaveTextContent("19.02.2026 (Kurucular Günü) tatil: bu tarihte ders yapılmaz, öteki haftalar taşınır");
    expect(save).toBeEnabled();
    await userEvent.click(screen.getByTestId("move-scope-week").querySelector("input")!);
    expect(screen.getByTestId("move-popover")).toHaveTextContent("19.02.2026 (Kurucular Günü) tatil: tatil gününe taşınamaz");
    expect(save).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
  });
});
