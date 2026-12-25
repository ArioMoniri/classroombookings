/**
 * Round-1 T-R1-41 on the learning memory: "Son sıfırlamalar" names the person by title + initials (the server's
 * subject_label), never "#98", and the standalone page has its own h1. #144: undoing a reset keeps the focus in the panel.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/client";
import { learningApi, type ResetRow } from "@/lib/api/learning";
import { I18nProvider } from "@/lib/i18n/provider";
import { LearningMemoryPanel } from "./learning-memory-panel";

vi.mock("@/lib/permissions", () => ({ usePermissions: () => ({ loading: false, perms: [], can: () => true, canAll: () => true }) }));
vi.mock("@/components/shell/term-switcher", () => ({ useActiveTerm: () => ({ term: { id: 2, code: "2026-GUZ" }, isLoading: false }) }));
vi.mock("@/lib/api/hooks", () => ({ useTerms: () => ({ data: [{ id: 2, code: "2026-GUZ" }] }) }));
vi.mock("@/components/onboarding/intake-memory", () => ({ IntakeMemoryPanel: () => null }));
// their own reads are not part of these tests (a reset waits for every learning read to be refreshed)
vi.mock("./learning-habits", () => ({ LearningHabits: () => null }));
vi.mock("./learning-versions", () => ({ LearningVersions: () => null }));

const row = (over: Partial<ResetRow>): ResetRow => ({ id: 7, kind: "RESET", scope: "person", value: "98", reason: "görev değişikliği", actor_id: 1, created_at: "2026-10-16T11:58:00", undo_until: "2026-11-15T11:58:00", days_left: 29, undoable: true, undone_at: null, purged_at: null, counts: {}, subject_label: "Öğr. Gör. A. Y. Y.", ...over });

function mount(heading?: "h1" | "h2") {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <LearningMemoryPanel heading={heading} />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("LearningMemoryPanel", () => {
  afterEach(() => vi.restoreAllMocks());

  it("names the person of a reset by title + initials, never by '#<id>'", async () => {
    vi.spyOn(learningApi, "summary").mockResolvedValue({ terms: [], observations: 10, hidden_by_reset: 2, suggestions: {} });
    vi.spyOn(learningApi, "resets").mockResolvedValue([row({}), row({ id: 6, kind: "ERASURE", subject_label: null, undoable: false, purged_at: "2026-10-15T10:00:00" })]);
    mount("h1");
    const rows = await screen.findAllByTestId("reset-row");
    expect(rows[0]).toHaveTextContent("Öğr. Gör. A. Y. Y.");
    expect(rows[1]).toHaveTextContent("kaydı bulunmayan kişi");
    for (const r of rows) expect(r.textContent).not.toMatch(/#\d/);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("stays an h2 where Settings mounts it under its own h1", async () => {
    vi.spyOn(learningApi, "summary").mockResolvedValue({ terms: [], observations: 0, hidden_by_reset: 0, suggestions: {} });
    vi.spyOn(learningApi, "resets").mockResolvedValue([]);
    mount();
    await screen.findByText("Henüz sıfırlama yok.");
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Öğrenme belleği" })).toBeInTheDocument();
  });

  describe("undoing a reset (#144)", () => {
    const texts = () => toast.getToasts().map((x) => ("title" in x ? String(x.title) : ""));
    const memory = (rows: ResetRow[]) => {
      vi.spyOn(learningApi, "summary").mockResolvedValue({ terms: [], observations: 0, hidden_by_reset: 24175, suggestions: {} });
      return vi.spyOn(learningApi, "resets").mockImplementation(async () => [...rows]);
    };
    afterEach(() => {
      toast.dismiss();
    });

    it("moves the focus to the undone row, says so, and takes the spent 'Geri al' toast away", async () => {
      const user = userEvent.setup();
      const rows: ResetRow[] = [];
      memory(rows);
      vi.spyOn(learningApi, "reset").mockImplementation(async () => (rows.push(row({ id: 9, scope: "all", value: null, subject_label: null })), rows[0]!));
      const undo = vi.spyOn(learningApi, "undoReset").mockImplementation(async () => (rows[0] = { ...rows[0]!, undoable: false, undone_at: "2026-10-16T12:00:00" }));
      mount("h1");
      await user.click(await screen.findByTestId("reset-all-open"));
      await user.type(await screen.findByTestId("reset-reason"), "deneme");
      await user.type(screen.getByTestId("reset-word"), "SIFIRLA");
      await user.click(screen.getByTestId("reset-confirm"));
      const button = await screen.findByTestId("reset-undo");
      await waitFor(() => expect(texts()).toEqual(["Sıfırlandı"]));
      button.focus();
      await user.keyboard("{Enter}");
      await waitFor(() => expect(screen.queryByTestId("reset-undo")).toBeNull());
      expect(undo).toHaveBeenCalledWith(9);
      expect(screen.getByTestId("reset-row")).toHaveFocus();
      expect(screen.getByTestId("reset-row")).toHaveAttribute("data-status", "undone");
      expect(texts()).toEqual(["Sıfırlama geri alındı"]);
    });

    it("keeps the focus on the button while it works and when the server refuses", async () => {
      const user = userEvent.setup();
      memory([row({})]);
      let refuse: (e: Error) => void = () => undefined;
      vi.spyOn(learningApi, "undoReset").mockImplementation(() => new Promise((_, no) => (refuse = no)));
      mount();
      const button = await screen.findByTestId("reset-undo");
      button.focus();
      await user.keyboard("{Enter}");
      await waitFor(() => expect(button).toHaveAttribute("aria-busy", "true"));
      expect(button).not.toHaveAttribute("disabled");
      expect(button).toHaveFocus();
      refuse(new HttpError(409, "olmadı"));
      await waitFor(() => expect(texts()).toEqual(["olmadı"]));
      expect(button).toHaveFocus();
    });
  });
});
