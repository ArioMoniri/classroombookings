/** AI readiness (owner report 2026-12): the checklist on /admin/ai › Genel bakış, the repair next to each gate. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { ReadinessCard, tabOf } from "./readiness-card";

const state = vi.hoisted(() => ({
  body: {} as Record<string, unknown>,
  calls: [] as { path: string; body?: unknown }[],
}));
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (...a: unknown[]) => toastSuccess(...a), error: (...a: unknown[]) => toastError(...a) } }));
vi.mock("@/lib/api/client", async (orig) => {
  const real = await orig<typeof import("@/lib/api/client")>();
  return {
    ...real,
    request: async (path: string, opts?: { body?: unknown }) => {
      state.calls.push({ path, body: opts?.body });
      if (path === "/ai/admin/readiness") return state.body;
      if (path === "/ai/admin/readiness/fix") {
        const b = opts?.body as { action: string };
        if (b.action === "route_helper") throw new real.HttpError(409, "no provider", { code: "no_provider", message_tr: "Anahtarı olan bir sağlayıcı yok.", message_en: "No provider has a key." });
        return { ...state.body, ready: true, failing: [], gates: (state.body.gates as Gate[]).map((g) => ({ ...g, state: "ok", fix: null })), applied: { helper: b.action } };
      }
      throw new Error(`unexpected ${path}`);
    },
  };
});

type Gate = { id: string; state: string; who: string; message: { tr: string; en: string }; fix: unknown; detail: Record<string, unknown> };
const gate = (id: string, st: string, fix: unknown, over: Partial<Gate> = {}): Gate => ({ id, state: st, who: "admin", message: { tr: `${id} tr`, en: `${id} en` }, fix, detail: {}, ...over });

const fresh = () => ({
  ready: false,
  failing: ["key", "routes", "kvkk_personal"],
  gates: [
    gate("key", "fail", { kind: "link", href: "/admin/ai?tab=providers" }),
    gate("provider", "ok", null),
    gate("routes", "fail", { kind: "action", action: "route_helper" }),
    gate("helper_enabled", "ok", null),
    gate("helper_mode", "fail", { kind: "action", action: "helper_ai_mode" }),
    gate("turn", "ok", null, { who: "server" }),
    gate("kvkk_personal", "fail", { kind: "link", href: "/admin/kvkk" }, { who: "kvkk", detail: { default: "excluded", grants: 0, people: 12 } }),
    gate("budget", "ok", null),
    gate("intake", "info", { kind: "link", href: "/settings?tab=ai" }),
  ],
  features: {},
});

function renderIt(locale: "tr" | "en" = "tr", go = vi.fn(), canEdit = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <I18nProvider initialLocale={locale}>
        <ReadinessCard go={go} canEdit={canEdit} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return go;
}

beforeEach(() => {
  state.calls = [];
  state.body = fresh();
  toastSuccess.mockClear();
  toastError.mockClear();
});

describe("tabOf", () => {
  it("knows the tabs of /admin/ai and nothing else", () => {
    expect(tabOf("/admin/ai?tab=providers")).toBe("providers");
    expect(tabOf("/admin/kvkk")).toBeNull();
    expect(tabOf("/settings?tab=ai")).toBeNull();
  });
});

describe("ReadinessCard", () => {
  it("lists only the open gates by default, with the state, the message in the UI language and who fixes it", async () => {
    renderIt("tr");
    const card = await screen.findByTestId("ai-readiness");
    expect(card).toHaveAttribute("data-ready", "false");
    expect(screen.getByTestId("ai-readiness-state")).toHaveTextContent("3 eksik");
    const rows = screen.getByTestId("ai-readiness-gates").querySelectorAll("li");
    expect(Array.from(rows).map((r) => r.getAttribute("data-testid"))).toEqual(["ai-readiness-gate-key", "ai-readiness-gate-routes", "ai-readiness-gate-helper_mode", "ai-readiness-gate-kvkk_personal", "ai-readiness-gate-intake"]);
    expect(screen.getByTestId("ai-readiness-gate-key")).toHaveTextContent("API anahtarı");
    expect(screen.getByTestId("ai-readiness-gate-key")).toHaveTextContent("key tr");
    expect(screen.getByTestId("ai-readiness-gate-kvkk_personal")).toHaveTextContent("Kurumun KVKK kararı; bu ekrandan değiştirilmez.");
    expect(screen.getByTestId("ai-readiness-gate-intake")).toHaveAttribute("data-state", "info");
    // all nine on request
    fireEvent.click(screen.getByTestId("ai-readiness-toggle"));
    expect(screen.getByTestId("ai-readiness-gates").querySelectorAll("li")).toHaveLength(9);
    expect(screen.getByTestId("ai-readiness-gate-turn")).toHaveAttribute("data-state", "ok");
  });

  it("a link repair switches the tab in place for /admin/ai and is a real link elsewhere (KVKK is never flipped here)", async () => {
    const go = renderIt("en");
    await screen.findByTestId("ai-readiness");
    fireEvent.click(screen.getByTestId("ai-readiness-fix-key"));
    expect(go).toHaveBeenCalledWith("providers");
    const kvkk = screen.getByTestId("ai-readiness-fix-kvkk_personal");
    expect(kvkk.tagName).toBe("A");
    expect(kvkk).toHaveAttribute("href", "/admin/kvkk");
    expect(kvkk).toHaveTextContent("Open the KVKK decision");
    expect(screen.getByTestId("ai-readiness-fix-intake")).toHaveAttribute("href", "/settings?tab=ai");
    expect(state.calls.filter((c) => c.path.endsWith("/fix"))).toHaveLength(0);
  });

  it("an action repair posts to /ai/admin/readiness/fix and the list turns green", async () => {
    renderIt("tr");
    await screen.findByTestId("ai-readiness");
    const btn = screen.getByTestId("ai-readiness-fix-helper_mode");
    expect(btn).toHaveTextContent("Yapay zekâ moduna al");
    fireEvent.click(btn);
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(state.calls.find((c) => c.path === "/ai/admin/readiness/fix")?.body).toEqual({ action: "helper_ai_mode", provider: undefined });
  });

  it("a refused repair shows the server's Turkish reason", async () => {
    renderIt("tr");
    await screen.findByTestId("ai-readiness");
    fireEvent.click(screen.getByTestId("ai-readiness-fix-routes"));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Anahtarı olan bir sağlayıcı yok."));
  });

  it("without edit rights the action buttons are not offered; links stay", async () => {
    renderIt("en", vi.fn(), false);
    await screen.findByTestId("ai-readiness");
    expect(screen.queryByTestId("ai-readiness-fix-routes")).toBeNull();
    expect(screen.getByTestId("ai-readiness-fix-key")).toBeInTheDocument();
  });

  it("says AI is ready when every gate is open", async () => {
    state.body = { ...fresh(), ready: true, failing: [], gates: (fresh().gates as Gate[]).map((g) => ({ ...g, state: "ok", fix: null })) };
    renderIt("en");
    expect(await screen.findByTestId("ai-readiness-state")).toHaveTextContent("AI is ready");
    expect(screen.getByText("Every gate is open: chat, the helper and file intake can answer with AI.")).toBeInTheDocument();
  });
});
