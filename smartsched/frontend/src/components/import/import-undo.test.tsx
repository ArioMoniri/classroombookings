// "Geri al" on the last workbook import: confirmed first, and a refusal names the later work it would lose.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { importJob } from "@/lib/api/adapters";
import { HttpError } from "@/lib/api/client";
import { importPreviewApi } from "@/lib/api/rf-admin";
import { ImportJob } from "@/lib/api/schemas";
import { I18nProvider } from "@/lib/i18n/provider";
import { ImportHistory } from "./import-history";

const job = (id: number, more: object = {}, summary: object = {}) =>
  ImportJob.parse(importJob({ id, kind: "exam-list", filename: `sinav-${id}.xlsx`, status: "DONE", created_at: "2026-12-20T09:00:00", source: "upload", created_by_name: "A. B.", summary: { rows_total: 4, warnings: [], ...summary }, ...more }));

function show(jobs: ImportJob[]) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="tr">
        <ImportHistory jobs={jobs} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe("import undo", () => {
  it("is offered on the undoable import only, and runs after the confirmation", async () => {
    const undo = vi.spyOn(importPreviewApi, "undo").mockResolvedValue(job(3));
    show([job(3, { undo: { created: 12, updated: 3, deleted: 1 } }), job(2), job(1, {}, { undone_at: "2026-12-19T10:00:00" })]);
    expect(screen.queryByTestId("import-history-undo-2")).toBeNull();
    expect(screen.getByTestId("import-history-1")).toHaveTextContent("Geri alındı");
    fireEvent.click(screen.getByTestId("import-history-undo-3"));
    expect(undo).not.toHaveBeenCalled();
    expect(screen.getByTestId("import-undo-dialog")).toHaveTextContent("eklenen 12 kayıt silinir, 4 kayıt önceki hâline döner");
    fireEvent.click(screen.getByTestId("import-undo-confirm"));
    await waitFor(() => expect(undo).toHaveBeenCalledWith(3));
    await waitFor(() => expect(screen.queryByTestId("import-undo-dialog")).toBeNull());
  });

  it("names the later work a refused undo would lose", async () => {
    const detail = {
      code: "later_edits",
      message: "Somebody worked on this data",
      message_tr: "Bu veriler üzerinde çalışılmış",
      blocked: [
        { entity: "exam_requests", id: 7, label: "PSY 277", reason: "changed" },
        { entity: "rooms", id: 9, label: null, reason: "in_use", used_by: "bookings" },
      ],
      blocked_total: 5,
    };
    vi.spyOn(importPreviewApi, "undo").mockRejectedValue(new HttpError(409, "Somebody worked on this data", detail));
    show([job(3, { undo: { created: 1, updated: 0, deleted: 0 } })]);
    fireEvent.click(screen.getByTestId("import-history-undo-3"));
    fireEvent.click(screen.getByTestId("import-undo-confirm"));
    const box = await screen.findByTestId("import-undo-refused");
    expect(box).toHaveTextContent("Bu veriler üzerinde çalışılmış");
    expect(box).toHaveTextContent("PSY 277: sonradan değiştirildi");
    expect(box).toHaveTextContent("9 numaralı kayıt: kullanımda");
    expect(box).toHaveTextContent("ve 3 kayıt daha");
    expect(screen.queryByTestId("import-undo-confirm")).toBeNull();
  });
});
