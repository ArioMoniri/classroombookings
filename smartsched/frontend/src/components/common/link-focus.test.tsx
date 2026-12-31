/** FL-R20-ACA-004: "Geçmişim" on /moderation/me and the refusal screen's way home leave with their page; the next page's
 *  heading takes the focus, not <body>. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AnchorHTMLAttributes } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MyRequests } from "@/components/moderation/moderation-console";
import * as client from "@/lib/api/client";
import { I18nProvider } from "@/lib/i18n/provider";
import { NoAccess } from "./no-access";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/moderation/me", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
// the router is not here: the press does what the page asks for, the test then draws the next page itself
vi.mock("next/link", () => ({
  default: ({ onClick, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...rest} onClick={(e) => (onClick?.(e), e.preventDefault())}>
      {children}
    </a>
  ),
}));

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function mount(page: React.ReactNode) {
  const at = (ui: React.ReactNode) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <main>{ui}</main>
      </I18nProvider>
    </QueryClientProvider>
  );
  const { rerender } = render(at(page));
  return () => rerender(at(<h1 key="next">Sonraki sayfa</h1>));
}
afterEach(() => {
  fireEvent.keyDown(document.body, { key: "Shift" }); // the person goes on: the last test's watch ends
  vi.restoreAllMocks();
});

describe("focus after a link that leaves with its page", () => {
  it("the refusal screen's way home", async () => {
    const next = mount(<NoAccess title="Bu sayfaya erişiminiz yok" body="…" />);
    const link = screen.getByTestId("no-access-home");
    link.focus();
    fireEvent.click(link);
    next();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Sonraki sayfa" })).toHaveFocus());
  });

  it("opened in a new tab, this page keeps its focus", async () => {
    const next = mount(<NoAccess title="Bu sayfaya erişiminiz yok" body="…" />);
    fireEvent.click(screen.getByTestId("no-access-home"), { ctrlKey: true });
    next();
    await wait(200);
    expect(screen.getByRole("heading")).not.toHaveFocus();
  });

  it("Geçmişim on Taleplerim", async () => {
    vi.spyOn(client, "request").mockImplementation(async (p: string) => {
      if (p === "/moderation/me") return { user_id: 7, instructor_id: 3, instructor_ids: [3], instructor: { id: 3, full_name: "S. E.", title: null }, visibility: "own", can_edit: false, can_add_preference: false, preferences: { pending: 0, accepted: 0, rejected: 0 }, current_term: { id: 2, code: "2026-GUZ", name: "Güz 2026-27" } } as never;
      if (p === "/approvals/mine") return [] as never;
      if (p === "/moderation/me/matchings") return { items: [], counts: { total: 0, unplaced: 0 } } as never;
      throw new Error(p);
    });
    const next = mount(<MyRequests />);
    const link = await screen.findByTestId("mine-history");
    link.focus();
    fireEvent.click(link);
    next();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Sonraki sayfa" })).toHaveFocus());
  });
});
