/**
 * FLT R4 #101: the Excel export is a fetch with the session and a blob download, never `window.open`. A refused
 * week (422) ends in one toast with the backend's Turkish sentence; a success names the file from Content-Disposition.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const toast = vi.hoisted(() => Object.assign(vi.fn(), { loading: vi.fn(() => "t1"), success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import { CapsuleToolbar, type CapsuleToolbarProps } from "./capsule-toolbar";
import { downloadExport, fileNameFrom } from "./export-download";
import type { CalendarModel } from "./model/index-model";

const model = { rooms: [], events: [], index: { run: { id: 7 }, weeks: [] } } as unknown as CalendarModel;
const noop = () => undefined;

function renderToolbar(extra: Partial<CapsuleToolbarProps>) {
  const props = {
    model, lens: "week", onLens: noop, board: "run", onBoard: noop, weekLabel: "Hafta 3", weeks: [], week: 3, onWeek: noop, onPrev: noop, onNext: noop, onToday: noop,
    onToggleSidebar: noop, subject: null, onSubject: noop, conflicts: 0, warnings: 0, onIssues: noop, canUndo: false, canRedo: false, onUndo: noop, onRedo: noop,
    density: "standard", onDensity: noop, runs: [], compare: null, onCompare: noop, onExport: noop, onShortcuts: noop, onSearch: noop, condensed: false, readOnly: false,
    ...extra,
  } as unknown as CapsuleToolbarProps;
  render(
    <I18nProvider initialLocale="tr">
      <CapsuleToolbar {...props} />
    </I18nProvider>,
  );
}

const openSpy = vi.fn();

beforeEach(() => {
  toast.loading.mockClear();
  toast.success.mockClear();
  toast.error.mockClear();
  openSpy.mockClear();
  vi.stubGlobal("open", openSpy);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Excel export download (FLT R4 #101)", () => {
  it("a 422 ends in one toast with the Turkish sentence from the body and never opens a tab", async () => {
    const body = { detail: { code: "weeks", message: "Week 3 is not part of run 7", message_en: "Week 3 is not part of run 7", message_tr: "3. hafta bu çalışmada yok" } };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status: 422, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const name = await downloadExport("/api/v1/runs/7/export?format=xlsx&weeks=3", { locale: "tr", busyLabel: "Yükleniyor…", fallbackName: "smartsched-run7.xlsx" });
    expect(name).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/runs/7/export?format=xlsx&weeks=3", expect.objectContaining({ credentials: "same-origin" }));
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error.mock.calls[0]?.[0]).toBe("3. hafta bu çalışmada yok");
    expect(toast.success).not.toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();
  });

  it("the English reader gets the English sentence", async () => {
    const body = { detail: { code: "weeks", message: "Week 3 is not part of run 7", message_tr: "3. hafta bu çalışmada yok" } };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 422 })));
    await downloadExport("/api/v1/runs/7/export?format=xlsx&weeks=3", { locale: "en", busyLabel: "Loading…", fallbackName: "smartsched-run7.xlsx" });
    expect(toast.error.mock.calls[0]?.[0]).toBe("Week 3 is not part of run 7");
  });

  it("a success saves the blob under the Content-Disposition name and names it in the toast", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("xlsx-bytes", { status: 200, headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="smartsched-run7-hafta3.xlsx"' } })));
    const createUrl = vi.fn(() => "blob:x");
    const revokeUrl = vi.fn();
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revokeUrl });
    const clicks: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this.download);
    });
    const name = await downloadExport("/api/v1/runs/7/export?format=xlsx&weeks=3", { locale: "tr", busyLabel: "Yükleniyor…", fallbackName: "smartsched-run7.xlsx" });
    expect(name).toBe("smartsched-run7-hafta3.xlsx");
    expect(clicks).toEqual(["smartsched-run7-hafta3.xlsx"]);
    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(toast.loading).toHaveBeenCalledWith("Yükleniyor…");
    expect(toast.success).toHaveBeenCalledWith("smartsched-run7-hafta3.xlsx", expect.objectContaining({ id: "t1" }));
    expect(openSpy).not.toHaveBeenCalled();
    click.mockRestore();
  });

  it("reads filename* (RFC 5987) before filename and falls back to the given name", () => {
    expect(fileNameFrom('attachment; filename="a.xlsx"', "f.xlsx")).toBe("a.xlsx");
    expect(fileNameFrom("attachment; filename*=UTF-8''smartsched-run7-d%C3%B6nem.xlsx; filename=\"x.xlsx\"", "f.xlsx")).toBe("smartsched-run7-dönem.xlsx");
    expect(fileNameFrom(null, "f.xlsx")).toBe("f.xlsx");
    expect(fileNameFrom("inline", "f.xlsx")).toBe("f.xlsx");
  });

  it("while a week export runs the menu item is busy and the ⋯ trigger says so", async () => {
    renderToolbar({ exporting: "week" });
    const more = screen.getByRole("button", { name: "Diğer" });
    expect(more).toHaveAttribute("aria-busy", "true");
    await userEvent.click(more);
    const week = await screen.findByRole("menuitem", { name: /İndiriliyor/ });
    expect(week).toHaveAttribute("aria-busy", "true");
    expect(week).toHaveAttribute("data-testid", "export-week");
    expect(screen.getByRole("menuitem", { name: "Tüm dönemi Excel'e aktar" })).not.toHaveAttribute("aria-busy", "true");
  });
});
