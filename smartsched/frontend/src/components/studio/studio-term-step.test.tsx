/**
 * Another term has its own draft, and that draft remembers its own step. Choosing the term (or the plan kind) on the
 * first step must keep the person there: it used to move them to the other draft's step once it had loaded.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const h = vi.hoisted(() => ({ replace: vi.fn(), query: "", term: 2, loading: false }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(h.query), usePathname: () => "/generate", useRouter: () => ({ push: vi.fn(), replace: h.replace }) }));
vi.mock("@/components/shell/term-switcher", () => ({ useActiveTerm: () => ({ term: { id: h.term }, terms: [], isLoading: false }) }));
vi.mock("@/components/common/page-header", () => ({ PageHeader: () => null }));
vi.mock("./studio-context", () => {
  const view = { activeRun: null, past: [], future: [], undo: vi.fn(), redo: vi.fn() };
  const store = { getState: () => view };
  const studio = { step: "scope", goStep: vi.fn(), advanced: false, setAdvanced: vi.fn(), store, state: { server: {}, status: "saved", local: {}, dirty: [] }, local: { horizon: "TERM", horizon_params: {} }, summary: { weeks: [], weekCount: 14, classesIn: 1, classesOut: 0, must: 0, tryTo: 0, problems: 0, readiness: "ready" }, sentence: {}, kind: "COURSE", termId: 2 };
  return { StudioProvider: ({ children }: { children: ReactNode }) => children, useStudio: () => ({ ...studio, state: { ...studio.state, server: h.loading ? null : {} } }), useStudioStore: (pick: (s: typeof view) => unknown) => pick(view) };
});
vi.mock("./use-generate", () => ({ GenerateProvider: ({ children }: { children: ReactNode }) => children, useGenerate: () => ({ generate: vi.fn() }) }));
vi.mock("./summary-panel", () => ({ SummaryPanel: () => null }));
vi.mock("./presets", () => ({ PresetMenu: () => null }));
vi.mock("./generate-step", () => ({ GenerateButton: () => null, GenerateStep: () => null }));
vi.mock("./check-step", () => ({ CheckStep: () => null }));
vi.mock("./classes-step", () => ({ ClassesStep: () => null }));
vi.mock("./rules-step", () => ({ RulesStep: () => null }));
vi.mock("./scope-step", () => ({
  ScopeStep: ({ onTerm, onKind }: { onTerm: () => void; onKind: (k: "EXAM") => void }) => (
    <>
      <button id="scope-term" onClick={onTerm}>term</button>
      <button onClick={() => onKind("EXAM")}>exams</button>
    </>
  ),
}));

import { StudioView } from "./studio-view";

const mount = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale="en">
        <StudioView />
      </I18nProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  h.replace.mockClear();
  h.query = "advanced=1";
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }));
});

describe("Studio, first step", () => {
  it("another term: the address keeps the first step and the rest of the query", async () => {
    mount();
    await userEvent.click(screen.getByText("term"));
    expect(h.replace).toHaveBeenCalledWith("/generate?advanced=1&step=scope", { scroll: false });
  });

  it("FL-R19-ADM-001: the field one changed has the focus again once the other term's draft is there", async () => {
    const view = mount();
    const ui = () => (
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider initialLocale="en">
          <StudioView />
        </I18nProvider>
      </QueryClientProvider>
    );
    view.rerender(ui());
    await userEvent.click(screen.getByText("term"));
    Object.assign(h, { term: 3, loading: true });
    view.rerender(ui());
    expect(screen.queryByText("term")).toBeNull();
    expect(document.body).toHaveFocus();
    h.loading = false;
    view.rerender(ui());
    expect(screen.getByText("term")).toHaveFocus();
    h.term = 2;
  });

  it("another plan kind: the same", async () => {
    mount();
    await userEvent.click(screen.getByText("exams"));
    expect(h.replace).toHaveBeenCalledWith("/generate?advanced=1&kind=EXAM&step=scope", { scroll: false });
  });
});
