/**
 * FLT R5 #111: the memory reset of "Tümü" sends the typed word to the server (`confirm_word`), so the word is not a
 * browser-only gate; a server 422 `reset_word_mismatch` reads under the field, the dialog stays open, focus stays on
 * the word and nothing is toasted.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { ResetDialog, resetToastId } from "./reset-dialog";

const sonner = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: sonner }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const row = { id: 1, scope: "all", value: null, reason: "check", counts: { observations: 3 }, created_at: "2026-10-18T10:00:00Z", undone_at: null, undoable_until: null, actor: null };

function renderAll(onOpenChange = vi.fn()) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <ResetDialog open onOpenChange={onOpenChange} scope="all" />
      </I18nProvider>
    </QueryClientProvider>,
  );
  fireEvent.change(screen.getByTestId("reset-reason"), { target: { value: "round 5 check" } });
  return onOpenChange;
}

afterEach(() => {
  vi.unstubAllGlobals();
  sonner.success.mockClear();
  sonner.error.mockClear();
});

describe("ResetDialog · the typed word reaches the server (FLT R5 #111)", () => {
  it("POST /learning/reset for 'Tümü' carries confirm_word exactly as typed", async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return json(row, 201);
    }));
    const onOpenChange = renderAll();
    fireEvent.change(screen.getByTestId("reset-word"), { target: { value: "sıfırla" } });
    fireEvent.click(screen.getByTestId("reset-confirm"));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({ scope: "all", value: null, reason: "round 5 check", confirm_word: "sıfırla" });
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("the 'Geri al' toast has an id made of the reset's own id, so undoing it elsewhere can take it away", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(row, 201)));
    renderAll();
    fireEvent.change(screen.getByTestId("reset-word"), { target: { value: "SIFIRLA" } });
    fireEvent.click(screen.getByTestId("reset-confirm"));
    await waitFor(() => expect(sonner.success).toHaveBeenCalledWith("Sıfırlandı", expect.objectContaining({ id: resetToastId(row.id) })));
  });

  it("a 422 reset_word_mismatch reads under the field, keeps the dialog open and the focus on the word; no toast", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ detail: { code: "reset_word_mismatch", message_tr: "Onay kelimesi eşleşmiyor.", message_en: "the confirmation word does not match" } }, 422)));
    const onOpenChange = renderAll();
    const word = screen.getByTestId("reset-word");
    fireEvent.change(word, { target: { value: "RESET" } });
    fireEvent.click(screen.getByTestId("reset-confirm"));
    const hint = await screen.findByTestId("reset-word-mismatch");
    expect(hint).toHaveTextContent("Yazılan kelime eşleşmiyor.");
    expect(hint).toHaveAttribute("role", "alert");
    expect(word).toHaveAttribute("aria-invalid", "true");
    expect(word).toHaveAttribute("aria-describedby", "reset-word-hint");
    expect(document.activeElement).toBe(word);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(sonner.success).not.toHaveBeenCalled();
    expect(sonner.error).not.toHaveBeenCalled();
    // the dialog is still there with its controls
    expect(screen.getByTestId("reset-dialog")).toBeInTheDocument();
  });
});
