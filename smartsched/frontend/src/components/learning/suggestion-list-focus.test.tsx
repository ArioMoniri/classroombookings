/**
 * FLT R5 #115, reopened in round 7: after Kabul et, Reddet and Ertele the focus goes to the receipt's "Geri al", after
 * Geri al to the card that came back; else to the next card or row, else to the heading. Never to <body>, at no moment.
 *
 * The first version of this file was green while the browser was not: its `suggestions` answer never changed, so nothing
 * happened when the refetch came back. The server here does what the real one does: a decided suggestion is no longer
 * open, it is ranked anew (a rejection lowers its score) and the list takes a while to come.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { learningApi, type Suggestion } from "@/lib/api/learning";
import { I18nProvider } from "@/lib/i18n/provider";
import { suggestion } from "./learning-model.test";
import { SuggestionList } from "./suggestion-list";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/permissions", () => ({ usePermissions: () => ({ loading: false, perms: [], can: () => true, canAll: () => true }) }));

const REFETCH_MS = 120;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cardOf = (id: number) => document.querySelector<HTMLElement>(`[data-testid="suggestion-card"][data-suggestion-id="${id}"]`)!;
const at = () => document.activeElement as HTMLElement;

/** every change of the document after which nothing had the focus */
const lost: string[] = [];
let watch: MutationObserver;
let reads = 0;

function mount(ids: number[], props: Partial<Parameters<typeof SuggestionList>[0]> = {}) {
  let rows: Suggestion[] = ids.map((id) => suggestion({ id }));
  reads = 0;
  const decide = (id: number, over: Partial<Suggestion>) => {
    const s = rows.find((x) => x.id === id)!;
    rows = [...rows.filter((x) => x.id !== id), { ...s, ...over }];
  };
  vi.spyOn(learningApi, "suggestions").mockImplementation(async () => {
    const answer = rows;
    if (reads++) await wait(REFETCH_MS);
    return answer;
  });
  vi.spyOn(learningApi, "accept").mockImplementation(async (id) => (decide(id, { state: "accepted", constraint_id: 9 }), { constraint_id: 9 } as never));
  vi.spyOn(learningApi, "reject").mockImplementation(async (id) => decide(id, { state: "dismissed" }) as never);
  vi.spyOn(learningApi, "snooze").mockImplementation(async (id) => decide(id, { state: "snoozed" }) as never);
  vi.spyOn(learningApi, "restore").mockImplementation(async (id) => (decide(id, { state: "open" }), { id, state: "open", undone: "dismissed", disabled_constraint_id: null }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <SuggestionList termId={2} canAct surface="moderation" {...props} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}
/** focus a card and only then watch: from here on the focus may not be lost for a moment */
async function on(id: number) {
  await screen.findAllByTestId("suggestion-card");
  cardOf(id).focus();
  watch.observe(document.body, { childList: true, subtree: true });
}
/** the refetch is in and the timers of the closing menus have run */
const settled = async (n = 2) => {
  await waitFor(() => expect(reads).toBeGreaterThanOrEqual(n));
  await wait(REFETCH_MS + 650);
};

beforeEach(() => {
  lost.length = 0;
  watch = new MutationObserver(() => {
    if (!document.activeElement || document.activeElement === document.body) lost.push(document.body.textContent?.slice(0, 80) ?? "");
  });
});
afterEach(() => {
  watch.disconnect();
  vi.restoreAllMocks();
});

describe("SuggestionList focus after a decision (#115)", () => {
  it.each([
    ["Kabul et", "{a}"],
    ["Reddet", "{d}{Tab}{Tab}{Tab}{Tab}{Enter}"],
    ["Ertele", "{s}"],
  ])("%s: the receipt's Geri al, also after the refetch ranked the card anew", async (_, keys) => {
    mount([41, 42, 43]);
    await on(41);
    await userEvent.keyboard(keys);
    const receipt = await screen.findByTestId("suggestion-receipt");
    expect(at()).toBe(screen.getByTestId("suggestion-undo"));
    await settled();
    expect(at()).toBe(screen.getByTestId("suggestion-undo"));
    // the receipt stays where its card was, so the next Tab is the next card
    expect(receipt.closest("li")!.nextElementSibling).toBe(cardOf(42).closest("li"));
    await userEvent.tab();
    expect(at()).toBe(cardOf(42));
    expect(lost).toEqual([]);
  });

  it("the only card: Geri al is there and has the focus", async () => {
    mount([41]);
    await on(41);
    await userEvent.keyboard("s");
    await screen.findByTestId("suggestion-receipt");
    await settled();
    expect(at()).toBe(screen.getByTestId("suggestion-undo"));
    expect(lost).toEqual([]);
  });

  it("a short list (max) keeps the receipt although the server ranks the card last", async () => {
    mount([41, 42, 43, 44], { max: 2, compact: true });
    await on(41);
    await userEvent.keyboard("s");
    await screen.findByTestId("suggestion-receipt");
    await settled();
    expect(at()).toBe(screen.getByTestId("suggestion-undo"));
    expect(lost).toEqual([]);
  });

  it("Geri al: the card that came back, before the refetch is in and after it", async () => {
    mount([41, 42]);
    await on(41);
    await userEvent.keyboard("s");
    await screen.findByTestId("suggestion-receipt");
    await settled();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByTestId("suggestion-receipt")).toBeNull());
    expect(at()).toBe(cardOf(41));
    await settled(3);
    expect(at()).toBe(cardOf(41));
    expect(lost).toEqual([]);
  });

  it("Geri al after Reddet brings the card back with its actions, not with the reasons still open", async () => {
    mount([41]);
    await on(41);
    await userEvent.keyboard("{d}{Enter}");
    await screen.findByTestId("suggestion-receipt");
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(at()).toBe(cardOf(41)));
    expect(screen.queryByTestId("dismiss-stale")).toBeNull();
    expect(screen.getByTestId("suggestion-reject")).toBeInTheDocument();
    expect(lost).toEqual([]);
  });

  it("Geri al in Geçmiş: the next row's Geri al, else the heading with a visible ring", async () => {
    mount([41, 42]);
    await on(41);
    await userEvent.keyboard("s");
    await screen.findByTestId("suggestion-receipt");
    await settled();
    await userEvent.tab();
    await userEvent.keyboard("s");
    await settled(3);
    await userEvent.click(screen.getByRole("tab", { name: /Geçmiş 2/ }));
    const [first, second] = screen.getAllByTestId("history-undo");
    first!.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.getAllByTestId("history-row")).toHaveLength(1));
    expect(at()).toBe(second);
    await settled(4);
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByTestId("history-row")).toBeNull());
    const heading = screen.getByRole("heading", { level: 2 });
    expect(at()).toBe(heading);
    expect(heading).toHaveClass("focus-visible:outline-2");
    expect(lost).toEqual([]);
  });

  it("a refetch that fails keeps the receipt and its Geri al", async () => {
    mount([41]);
    await on(41);
    vi.mocked(learningApi.suggestions).mockRejectedValue(new Error("offline"));
    await userEvent.keyboard("s");
    await screen.findByTestId("suggestion-receipt");
    await wait(300);
    expect(at()).toBe(screen.getByTestId("suggestion-undo"));
  });
});
