/**
 * #115, reopened in round 7 (FL-R7-ACA-001, FL-R7-ADM-004): a person with one open suggestion. The profile showed the
 * short list only while a suggestion was open, so the last decision took the whole section away: no receipt, no
 * "Geri al", focus on <body>. The list alone (suggestion-list-focus.test.tsx) could not show that.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { suggestion } from "@/components/learning/learning-model.test";
import { learningApi } from "@/lib/api/learning";
import { I18nProvider } from "@/lib/i18n/provider";
import { PersonProfile } from "./person-profile";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/permissions", () => ({ usePermissions: () => ({ loading: false, perms: [], can: (p: string) => p !== "planning.admin", canAll: () => true }) }));
vi.mock("@/components/shell/term-switcher", () => ({ useActiveTerm: () => ({ term: { id: 2 } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/moderation/people/70", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/api/moderation", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/moderation")>()),
  useHistory: () => ({
    isError: false,
    data: { instructor: { id: 70, name: "E. Y.", title: null, linked_user: false }, accessibility: "no", terms: [{ term_id: 2, term_code: "2026-GUZ", term_name: "Güz 2026-27", run: null, source: "planner", counts: {}, match_rate: null, items: [], bookings: [], learned: [] }] },
  }),
}));

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
afterEach(() => vi.restoreAllMocks());

function mount(state: "open" | "none") {
  let row = suggestion({ id: 41 });
  const list = vi.spyOn(learningApi, "suggestions").mockImplementation(async () => (state === "open" ? [row] : []));
  vi.spyOn(learningApi, "snooze").mockImplementation(async () => void (row = { ...row, state: "snoozed" }) as never);
  vi.spyOn(learningApi, "restore").mockImplementation(async () => ((row = { ...row, state: "open" }), { id: 41, state: "open", undone: "snoozed", disabled_constraint_id: null }) as never);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <PersonProfile instructorId={70} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return list;
}

describe("a person's last open suggestion", () => {
  it("leaves its receipt with Geri al, focused, and Geri al brings the card back", async () => {
    const list = mount("open");
    (await screen.findByTestId("suggestion-card")).focus();
    await userEvent.keyboard("s");
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    await wait(700);
    expect(screen.getByTestId("suggestion-receipt")).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByTestId("suggestion-undo"));
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId("suggestion-card")));
  });

  it("nothing to review: no section at all", async () => {
    const list = mount("none");
    await waitFor(() => expect(list).toHaveBeenCalled());
    await wait(50);
    expect(screen.queryByTestId("suggestions-moderation")).toBeNull();
  });
});
