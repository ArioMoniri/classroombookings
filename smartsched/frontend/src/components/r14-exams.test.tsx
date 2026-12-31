/** FL-R14-ADM-001: the university sets the day and hour of an exam; by hand only its room changes freely. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MoveDialog } from "@/components/timetable/move-dialog";
import { checkMove } from "@/components/timetable/model/check";
import { buildModel, eventsOf } from "@/components/timetable/model/index-model";
import { I18nProvider } from "@/lib/i18n/provider";
import { fixtureIndex } from "@/test/fixtures/calendar-index";

function examModel(openTime = false) {
  const index = fixtureIndex();
  return buildModel({ ...index, run: { ...index.run, kind: "EXAM" }, assignments: index.assignments.map((a) => ({ ...a, open_time: openTime })) });
}
const pick = (m: ReturnType<typeof examModel>) => eventsOf(m, 1, 3).find((e) => e.a.label === "BME 419 §1")!;
const other = (m: ReturnType<typeof examModel>, room: number) => m.index.rooms.find((r) => r.id !== room && !r.tags.length)!.id;

afterEach(() => vi.unstubAllGlobals());

describe("FL-R14-ADM-001 the time of an exam", () => {
  it("another day, hour or length is refused, another room is not", () => {
    const m = examModel();
    const ev = pick(m);
    const codes = (t: Partial<{ room: number; day: number; sp: number; ep: number }>) => checkMove(m, ev, { room: ev.room, day: ev.day, sp: ev.sp, ep: ev.ep, ...t }).hard.map((h) => h.code);
    expect(codes({ room: other(m, ev.room) })).not.toContain("exam_time");
    expect(codes({ day: ev.day === 5 ? 4 : 5 })).toContain("exam_time");
    expect(codes({ sp: ev.sp + 1, ep: ev.ep + 1 })).toContain("exam_time");
    expect(codes({ ep: ev.ep + 1 })).toContain("exam_time");
  });

  it("an exam the run dated itself still moves", () => {
    const m = examModel(true);
    const ev = pick(m);
    expect(checkMove(m, ev, { room: ev.room, day: ev.day === 5 ? 4 : 5, sp: ev.sp, ep: ev.ep }).hard.map((h) => h.code)).not.toContain("exam_time");
  });

  function dialog(canForce: boolean) {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    const m = examModel();
    const ev = pick(m);
    const onConfirm = vi.fn(async () => true);
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider initialLocale="tr">
          <MoveDialog model={m} ev={ev} week={3} open onOpenChange={() => undefined} onConfirm={onConfirm} canForce={canForce} initialTarget={{ room: ev.room, day: ev.day === 5 ? 4 : 5, sp: ev.sp }} />
        </I18nProvider>
      </QueryClientProvider>,
    );
    return onConfirm;
  }

  it("the sheet says who set the time and that people must be told, and asks for a reason", async () => {
    const onConfirm = dialog(true);
    const sheet = await screen.findByTestId("move-dialog");
    expect(sheet).toHaveTextContent("Bu sınavın gününü ve saatini üniversite belirledi");
    expect(sheet).toHaveTextContent("öğrencilere ve gözetmenlere haber verilmesi gerekir");
    const force = screen.getByTestId("move-force");
    expect(force).toHaveTextContent("Sınavın saatini değiştir");
    expect(force).toBeDisabled();
    fireEvent.change(screen.getByTestId("move-force-reason"), { target: { value: "Dekanlık yazısı" } });
    fireEvent.click(force);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.anything(), expect.anything(), "Dekanlık yazısı"));
  });

  it("a planner reads that the room is still theirs to change", async () => {
    dialog(false);
    expect(await screen.findByTestId("move-force-admin-only")).toHaveTextContent("Dersliği siz de değiştirebilirsiniz");
    expect(screen.queryByTestId("move-force")).toBeNull();
  });
});
