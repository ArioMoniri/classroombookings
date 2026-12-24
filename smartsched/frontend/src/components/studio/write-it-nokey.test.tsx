import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StudioMeta } from "@/lib/api/studio-schemas";
import { I18nProvider } from "@/lib/i18n/provider";
import { studioMeta } from "@/test/fixtures/studio-meta";
import { WriteIt, exampleFor } from "./write-it";

const meta = StudioMeta.parse(studioMeta());
let text = "";
let isAdmin = true;
const state = { nlText: text, setNlText: (v: string) => (text = v), addTray: vi.fn() };
vi.mock("./studio-context", () => ({
  useStudio: () => ({ termId: 3, store: { getState: () => state }, goStep: vi.fn(), meta, kind: "COURSE", sentence: { programs: ["Hemşirelik", "Tıp"] }, isAdmin }),
  useStudioStore: (sel: (s: typeof state) => unknown) => sel({ ...state, nlText: text }),
}));
vi.mock("./studio-data", () => ({ useStudioData: () => ({ rooms: [] }) }));
vi.mock("@/lib/api/ai-admin", async (orig) => ({ ...(await orig<typeof import("@/lib/api/ai-admin")>()), useMyAiUsage: () => ({ data: undefined }) }));

function renderIt(onOpenTemplate = vi.fn()) {
  const utils = render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="tr">
        <WriteIt noKey onOpenTemplate={onOpenTemplate} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return { ...utils, onOpenTemplate };
}

beforeEach(() => {
  text = "";
  isAdmin = true;
});

describe("WriteIt without an AI key (#72)", () => {
  it("the notice names Kurulum › Yapay zekâ with a link to /admin/ai for administrators, no link for planners", () => {
    const { unmount } = renderIt();
    const note = screen.getByTestId("no-key");
    expect(note).toHaveTextContent("Kurulum");
    expect(note).not.toHaveTextContent("Ayarlar → YZ");
    expect(note.querySelector("a")).toHaveAttribute("href", "/admin/ai");
    unmount();
    isAdmin = false;
    renderIt();
    expect(screen.getByTestId("no-key").querySelector("a")).toBeNull();
  });

  it("Kurala çevir stays visible with a visible reason it is off", () => {
    text = "Cuma öğleden sonra ders olmasın";
    renderIt();
    const btn = screen.getByTestId("nl-analyse");
    expect(btn).toBeVisible();
    expect(btn).toBeDisabled();
    const reason = screen.getByTestId("nl-analyse-reason");
    expect(reason).toBeVisible();
    expect(reason).toHaveTextContent(/kapalı/i);
    expect(btn.getAttribute("aria-describedby")).toContain(reason.id);
  });

  it("Enter on a sentence that equals an example (case, spaces, apostrophes folded) opens that template", async () => {
    text = "hemşirelik 1. sınıf  17:30’dan sonra ders  almasın";
    const { onOpenTemplate } = renderIt();
    const area = screen.getByTestId("rule-composer-input");
    area.focus();
    await userEvent.keyboard("{Enter}");
    expect(onOpenTemplate).toHaveBeenCalledTimes(1);
    expect(onOpenTemplate.mock.calls[0][0]).toMatchObject({ templateId: "no_classes_after", hardness: "hard" });
    // the button does the same for that sentence instead of staying dead
    expect(screen.getByTestId("nl-analyse")).toBeEnabled();
    await userEvent.click(screen.getByTestId("nl-analyse"));
    expect(onOpenTemplate).toHaveBeenCalledTimes(2);
  });

  it("Enter on any other sentence does not open a template", async () => {
    text = "Cuma öğleden sonra ders olmasın";
    const { onOpenTemplate } = renderIt();
    screen.getByTestId("rule-composer-input").focus();
    await userEvent.keyboard("{Enter}");
    expect(onOpenTemplate).not.toHaveBeenCalled();
  });
});

describe("exampleFor", () => {
  const chips = [
    { key: "a", label: "Hemşirelik 1. sınıf 17:30'dan sonra ders almasın" },
    { key: "b", label: "Akşam dersleri B ve C bloklarda olsun." },
  ];
  it("folds case, repeated spaces, apostrophe variants and a final full stop", () => {
    expect(exampleFor("HEMŞİRELİK 1. sınıf 17:30’dan   sonra ders almasın.", chips)).toBe("a");
    expect(exampleFor("akşam dersleri b ve c bloklarda olsun", chips)).toBe("b");
    expect(exampleFor("akşam dersleri B blokta olsun", chips)).toBeNull();
    expect(exampleFor("", chips)).toBeNull();
  });
});
