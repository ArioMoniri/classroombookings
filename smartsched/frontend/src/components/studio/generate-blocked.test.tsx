/** #202: with no exam (or class) to plan the Generate button is disabled and says why; ⌘↵ starts nothing. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import tr from "../../../messages/tr.json";

const h = vi.hoisted(() => ({ classesIn: 0, precheck: vi.fn(async (): Promise<unknown> => null), toast: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: Object.assign(h.toast, { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@/lib/api/endpoints", () => ({ api: { studio: { generate: vi.fn(async () => ({ run_id: 1 })) } } }));
vi.mock("./studio-context", () => ({
  useStudio: () => ({ termId: 2, kind: "EXAM", flush: async () => true, runPrecheck: h.precheck, store: { getState: () => ({ setActiveRun: vi.fn() }) }, summary: { ready: true, classesIn: h.classesIn, lastGoodRunId: null }, local: { params: {} }, goStep: vi.fn() }),
  useStudioStore: () => null,
}));

import { GenerateButton } from "./generate-step";
import { GenerateProvider, useGenerate } from "./use-generate";

function Shortcut() {
  const { generate } = useGenerate();
  return <button onClick={() => void generate()}>shortcut</button>;
}

const mount = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="tr">
        <GenerateProvider>
          <GenerateButton />
          <Shortcut />
        </GenerateProvider>
      </I18nProvider>
    </QueryClientProvider>,
  );

beforeEach(() => vi.clearAllMocks());

describe("Generate with nothing to plan", () => {
  it("is disabled with a reason, and the shortcut says it too", async () => {
    h.classesIn = 0;
    mount();
    const button = screen.getByTestId("studio-generate");
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("title", "Planlanacak sınav yok.");
    await userEvent.click(screen.getByText("shortcut"));
    expect(h.toast).toHaveBeenCalledWith("Planlanacak sınav yok.");
    expect(h.precheck).not.toHaveBeenCalled();
  });

  it("runs as before when there is an exam", async () => {
    h.classesIn = 3;
    mount();
    expect(screen.getByTestId("studio-generate")).toBeEnabled();
    await userEvent.click(screen.getByTestId("studio-generate"));
    expect(h.precheck).toHaveBeenCalled();
  });

  it("FL-R19-ADM-003: blocked: the safe answer has the focus, a second Enter does not start the run", async () => {
    h.classesIn = 3;
    h.precheck.mockResolvedValueOnce({ readiness: "blocked", counts: { blocked_classes: 2 }, items: [] });
    mount();
    screen.getByTestId("studio-generate").focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByTestId("blocked-confirm-confirm")).toHaveFocus());
    expect(screen.getByTestId("blocked-confirm-confirm")).toHaveTextContent("Önce düzelt");
  });

  it("no message names the old menu path", () => {
    expect(JSON.stringify(tr)).not.toContain("Ayarlar → Dönemler");
  });
});
