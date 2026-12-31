/**
 * FLT R5 #115: the habit editor's Save keeps the focus while it works (aria-busy, no `disabled`), and when the editor
 * closes after the save the focus goes to the row's "Düzenle" button, never to <body>.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { LearningHabits } from "./learning-habits";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const prior = {
  id: 7, term_id: 2, attribute: "building", value: "A", value_label: { tr: "A blok", en: "Block A" }, weight: 3, confidence: 0.7,
  subject: { type: "instructor", id: 3, label: "Dr. Öğr. Üyesi E. Y." }, explanation: { tr: "E. Y. derslerini A blokta veriyor.", en: "E. Y. teaches in block A." }, evidence: {},
};

afterEach(() => vi.unstubAllGlobals());

describe("habit editor focus (#115)", () => {
  it("after Save the editor closes and the row's Düzenle button has the focus", async () => {
    let pending: (() => void) | null = null;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (/\/learning\/priors\/7\/habit/.test(url) && init?.method === "PUT") {
        await new Promise<void>((r) => (pending = r));
        return json({ ...prior, evidence: { habit: { state: "disabled" } } });
      }
      return json([prior]);
    }));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider initialLocale="tr">
          <LearningHabits termId={2} />
        </I18nProvider>
      </QueryClientProvider>,
    );
    const edit = await screen.findByTestId("habit-edit");
    await userEvent.click(edit);
    await userEvent.click(screen.getByTestId("habit-do-disabled"));
    const save = screen.getByTestId("habit-save");
    await userEvent.click(save);
    // while the request runs: busy, still focusable, still the active element
    await waitFor(() => expect(save).toHaveAttribute("aria-busy", "true"));
    expect(save).not.toHaveAttribute("disabled");
    expect(document.activeElement).toBe(save);
    pending!();
    await waitFor(() => expect(screen.queryByTestId("habit-form")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId("habit-edit")));
    expect(document.activeElement).not.toBe(document.body);
  });
});
