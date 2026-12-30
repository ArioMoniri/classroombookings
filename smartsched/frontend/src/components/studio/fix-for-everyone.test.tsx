/** L320: the change of a fix reaches the term's data only after a confirmation; the exam texts name exams and requests. */
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/endpoints";
import type { ClassRow } from "@/lib/api/studio-schemas";
import { I18nProvider } from "@/lib/i18n/provider";
import { FixForEveryone } from "./fix-for-everyone";
import { useHumanSummary } from "./generate-step";
import { runOps, type Op } from "./studio-history";
import { createStudioStore } from "./studio-store";

const h = vi.hoisted(() => ({ studio: {} as Record<string, unknown>, edit: vi.fn() }));
vi.mock("./studio-context", async () => {
  const { useStore } = await import("zustand");
  return { useStudio: () => h.studio, useStudioStore: (sel: (s: unknown) => unknown) => useStore(h.studio.store as never, sel as never) };
});
vi.mock("./use-class-edit", () => ({ useClassEdit: () => ({ edit: h.edit }) }));

const rows = [{ id: 1 }, { id: 2 }] as ClassRow[];

beforeEach(() => {
  h.edit.mockReset().mockResolvedValue(true);
  h.studio = { store: createStudioStore(), refresh: vi.fn().mockResolvedValue(undefined) };
});

describe("a fix for everyone", () => {
  it("asks, then writes the classes once and closes", async () => {
    const store = h.studio.store as ReturnType<typeof createStudioStore>;
    render(<I18nProvider initialLocale="tr"><FixForEveryone /></I18nProvider>);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    act(() => store.setState({ fixOffer: { rows, patch: { enrolment: 40 }, label: "Kontenjanı 40 yap" } }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("2 dersin dönem verisi değişir");
    expect(h.edit).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole("button", { name: "Dönemin verisine yaz" }));
    expect(h.edit).toHaveBeenCalledExactlyOnceWith(rows, { enrolment: 40 }, "Kontenjanı 40 yap");
    await waitFor(() => expect(store.getState().fixOffer).toBeNull());
  });
});

describe("an exam fix for everyone", () => {
  it("writes each exam request once and its undo puts the old number of salons back", async () => {
    const store = h.studio.store as ReturnType<typeof createStudioStore>;
    const record = vi.fn();
    h.studio.record = record;
    const put = vi.spyOn(api.requests, "updateExam").mockResolvedValue({} as never);
    render(<I18nProvider initialLocale="tr"><FixForEveryone /></I18nProvider>);
    const exams = [{ id: 7, requested_room_count: 1 }, { id: 8 }] as ClassRow[];
    act(() => store.setState({ fixOffer: { rows: exams, exam: { requested_room_count: 3 }, label: "En fazla 3 salon" } }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("2 sınav talebinin dönem verisi değişir");
    await userEvent.setup().click(screen.getByRole("button", { name: "Dönemin verisine yaz" }));
    await waitFor(() => expect(store.getState().fixOffer).toBeNull());
    expect(h.edit).not.toHaveBeenCalled();
    expect(put.mock.calls).toEqual([[7, { requested_room_count: 3 }], [8, { requested_room_count: 3 }]]);
    const [label, undo] = record.mock.calls[0] as [string, Op[]];
    expect(label).toBe("En fazla 3 salon");
    put.mockClear();
    expect(await runOps(store, undo)).toEqual(["classes", "summary"]);
    expect(put.mock.calls).toEqual([[7, { requested_room_count: 1 }], [8, { requested_room_count: null }]]);
  });
});

describe("exam plans", () => {
  it("say the exams and their requests in the server's words", () => {
    const Say = () => <p>{useHumanSummary()}</p>;
    Object.assign(h.studio, { kind: "EXAM", summary: { ready: true, rooms: 4, weeks: [15] }, summaryData: { human_summary: { tr: "SmartSched 12 sınavı (15 talep) 4 salona yerleştirecek.", en: "" } } });
    render(<I18nProvider initialLocale="tr"><Say /></I18nProvider>);
    expect(screen.getByText(/12 sınavı \(15 talep\)/)).toBeInTheDocument();
  });
});
