/**
 * FLT R5 #115: after Reddet (a reason chip), Ertele and Geri al the focus has a deterministic target, as Kabul et
 * already had: the next card in reading order (the one before it when it was the last), the restored card after an
 * undo, the heading when nothing is left. Never <body>.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { learningApi } from "@/lib/api/learning";
import { I18nProvider } from "@/lib/i18n/provider";
import { suggestion } from "./learning-model.test";
import { SuggestionList } from "./suggestion-list";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/permissions", () => ({ usePermissions: () => ({ loading: false, perms: [], can: () => true, canAll: () => true }) }));

const cardOf = (id: number) => document.querySelector<HTMLElement>(`[data-testid="suggestion-card"][data-suggestion-id="${id}"]`)!;

function mount(ids: number[]) {
  const rows = ids.map((id) => suggestion({ id }));
  vi.spyOn(learningApi, "suggestions").mockResolvedValue(rows);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <SuggestionList termId={2} canAct surface="moderation" />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe("SuggestionList focus after a decision (#115)", () => {
  it("a reject chip moves the focus to the next card", async () => {
    mount([41, 42, 43]);
    vi.spyOn(learningApi, "reject").mockResolvedValue(undefined as never);
    await screen.findAllByTestId("suggestion-card");
    fireEvent.click(cardOf(42).querySelector('[data-testid="suggestion-reject"]')!);
    fireEvent.click(screen.getByTestId("dismiss-stale"));
    await screen.findByTestId("suggestion-receipt");
    await waitFor(() => expect(document.activeElement).toBe(cardOf(43)));
    expect(document.activeElement).not.toBe(document.body);
  });

  it("a snooze on the last card moves the focus to the card before it", async () => {
    mount([41, 42]);
    vi.spyOn(learningApi, "snooze").mockResolvedValue(undefined as never);
    await screen.findAllByTestId("suggestion-card");
    // the `s` key on the card is the snooze shortcut (next solve)
    fireEvent.keyDown(cardOf(42), { key: "s" });
    await screen.findByTestId("suggestion-receipt");
    await waitFor(() => expect(document.activeElement).toBe(cardOf(41)));
  });

  it("Geri al on the receipt focuses the card that came back", async () => {
    mount([41, 42]);
    vi.spyOn(learningApi, "reject").mockResolvedValue(undefined as never);
    vi.spyOn(learningApi, "restore").mockResolvedValue({ id: 41, state: "open", undone: "dismissed", disabled_constraint_id: null });
    await screen.findAllByTestId("suggestion-card");
    fireEvent.keyDown(cardOf(41), { key: "d" });
    fireEvent.click(screen.getByTestId("dismiss-skip"));
    await screen.findByTestId("suggestion-receipt");
    fireEvent.click(screen.getByTestId("suggestion-undo"));
    await waitFor(() => expect(screen.queryByTestId("suggestion-receipt")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(cardOf(41)));
  });

  it("the only card decided: the list heading takes the focus", async () => {
    mount([41]);
    vi.spyOn(learningApi, "snooze").mockResolvedValue(undefined as never);
    await screen.findAllByTestId("suggestion-card");
    fireEvent.keyDown(cardOf(41), { key: "s" });
    await screen.findByTestId("suggestion-receipt");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 2 })));
  });
});
