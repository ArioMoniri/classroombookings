import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/client";
import { I18nProvider } from "@/lib/i18n/provider";
import { UploadPanel, filesUsed, followStage, toTrayItems } from "./upload-panel";
import { WriteIt } from "./write-it";

let text = "Akşam dersleri B blokta olsun";
const state: { nlText: string; setNlText: (v: string) => void; addTray: ReturnType<typeof vi.fn>; sourceQuote?: string | null } = { nlText: text, setNlText: (v: string) => (text = v), addTray: vi.fn() };
vi.mock("./studio-context", () => ({
  useStudio: () => ({ termId: 3, store: { getState: () => state }, goStep: vi.fn(), meta: { templates: [] }, kind: "COURSE", sentence: { programs: [] } }),
  useStudioStore: (sel: (s: typeof state) => unknown) => sel({ ...state, nlText: text }),
}));
vi.mock("./studio-data", () => ({ useStudioData: () => ({ rooms: [] }) }));
let usage: Record<string, unknown> | undefined;
vi.mock("@/lib/api/ai-admin", async (orig) => ({ ...(await orig<typeof import("@/lib/api/ai-admin")>()), useMyAiUsage: () => ({ data: usage }) }));
const elicit = vi.fn();
const uploadPreferences = vi.fn();
vi.mock("@/lib/api/endpoints", async (orig) => {
  const real = await orig<typeof import("@/lib/api/endpoints")>();
  return { ...real, api: { ...real.api, studio: { ...real.api.studio, elicit: (...a: unknown[]) => elicit(...a), uploadPreferences: (...a: unknown[]) => uploadPreferences(...a) } } };
});

function renderIt() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="tr">
        <WriteIt noKey={false} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  usage = undefined;
  elicit.mockReset();
  text = "Akşam dersleri B blokta olsun";
});

describe("WriteIt AI usage (wave 3 integration)", () => {
  it("shows the AI notice and the near-limit banner", () => {
    usage = { state: "soft", org_state: "ok", pct: 85, daily_pct: 85, monthly_pct: 10 };
    renderIt();
    expect(screen.getByTestId("write-it").querySelector("[data-testid=ai-notice]")).not.toBeNull();
    expect(screen.getByTestId("ai-banner-near")).toBeInTheDocument();
  });

  it("a guardrail / limit refusal is told in Turkish, not as an HTTP status line", async () => {
    elicit.mockRejectedValue(
      new HttpError(429, "429 Too Many Requests", { detail: { code: "ai_limit_reached", message_en: "You reached your AI limit.", message_tr: "Yapay zekâ sınırınıza ulaştınız." } }),
    );
    renderIt();
    await userEvent.click(screen.getByTestId("nl-analyse"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Yapay zekâ sınırınıza ulaştınız.");
    expect(alert).not.toHaveTextContent("429");
  });
});

describe("the sentence behind a suggestion", () => {
  it("is marked over the text box, out of reach of the pointer and of screen readers", () => {
    text = "Tıp A blokta olsun. Akşam dersleri B blokta olsun.";
    state.sourceQuote = "akşam dersleri B blokta olsun";
    renderIt();
    const layer = screen.getByTestId("source-mark");
    expect(layer.textContent).toBe(text);
    expect(layer.querySelector("mark")).toHaveTextContent("Akşam dersleri B blokta olsun");
    expect(layer).toHaveAttribute("aria-hidden", "true");
    expect(layer.className).toContain("pointer-events-none");
    state.sourceQuote = null;
  });

  it("nothing is laid over the box without one", () => {
    renderIt();
    expect(screen.queryByTestId("source-mark")).toBeNull();
  });
});

describe("an upload's stages and files", () => {
  it("asks until the server no longer knows the upload", async () => {
    vi.useFakeTimers();
    const read = vi.fn().mockResolvedValueOnce({ stage: "file", part: 0, parts: 0 }).mockResolvedValueOnce({ stage: "rules", part: 2, parts: 3 }).mockRejectedValue(new HttpError(404, "upload not found"));
    const on = vi.fn();
    followStage(read, on);
    await vi.advanceTimersByTimeAsync(9000);
    expect(on.mock.calls.map(([s]) => s.stage)).toEqual(["file", "rules"]);
    expect(read).toHaveBeenCalledTimes(3);
    const stop = followStage(read, on);
    stop();
    await vi.advanceTimersByTimeAsync(9000);
    expect(read).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });

  it("lists the files behind this term's rules, the most used first", () => {
    const from = (file: string, source = "UPLOAD") => ({ source, source_ref: { file, row: 2 } });
    expect(filesUsed([from("b.xlsx"), from("a.docx"), from("a.docx"), from("liste.xlsx", "FILE"), { source: "UPLOAD", source_ref: null }])).toEqual([{ file: "a.docx", n: 2 }, { file: "b.xlsx", n: 1 }]);
  });

  it("a row read from a table brings its neighbours to the review", () => {
    const res = { proposals: [], section_edits: [], unparsed: [{ text: "x", reason: "y", source_ref: { file: "a.xlsx", row: 3 } }], source_rows: [{ sheet: null, header: ["Ders"], rows: [{ row: 2, cells: ["A"] }, { row: 3, cells: ["B"] }] }] };
    expect(toTrayItems(res, "a.xlsx", "p")[0]!.around?.rows.map((r) => [r.row, r.hit])).toEqual([[2, false], [3, true]]);
  });
});

describe("UploadPanel AI usage (wave 3 integration)", () => {
  it("shows the AI notice, the at-limit banner and a refused upload in Turkish", async () => {
    usage = { state: "hard", org_state: "ok", pct: 100, daily_pct: 100, monthly_pct: 30 };
    uploadPreferences.mockRejectedValue(
      new HttpError(422, "422 Unprocessable Entity", { detail: { code: "prompt_injection_override", message_en: "This text tries to change the assistant's instructions.", message_tr: "Bu metin asistanın talimatlarını değiştirmeye çalışıyor." } }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider initialLocale="tr">
          <UploadPanel onClose={() => undefined} />
        </I18nProvider>
      </QueryClientProvider>,
    );
    const panel = screen.getByTestId("upload-panel");
    expect(panel.querySelector("[data-testid=ai-notice]")).not.toBeNull();
    expect(screen.getByTestId("ai-banner-at")).toBeInTheDocument();
    await userEvent.upload(screen.getByTestId("upload-input"), new File(["x"], "tercihler.docx"));
    expect(await screen.findByText("Bu metin asistanın talimatlarını değiştirmeye çalışıyor.")).toBeInTheDocument();
  });
});
