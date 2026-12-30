/**
 * #141 (FL-R6-ADM-002): "Başla" and "Devam et" replace the landing with the wizard, so the control that had the focus is
 * gone: the step heading takes it (with a visible ring). A page opened by its address keeps the focus where the browser
 * put it.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DraftListItem, DraftOut, draftsApi } from "@/lib/api/program-drafts";
import { I18nProvider } from "@/lib/i18n/provider";
import { newPayload } from "./wizard-model";

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("step=program"), usePathname: () => "/programs/new", useRouter: () => nav }));
vi.mock("@/lib/permissions", () => ({ usePermissions: () => ({ loading: false, perms: [], can: () => true, canAll: () => true }) }));
vi.mock("@/lib/api/hooks", async (orig) => ({ ...(await orig<typeof import("@/lib/api/hooks")>()), useTerms: () => ({ data: [{ id: 3, code: "2027-BAHAR", name: "Bahar 2027", start_date: "2027-02-08" }] }), useRooms: () => ({ data: [] }) }));

import { ProgramWizard } from "./program-wizard";

const base = { id: 7, term_id: 3, status: "draft", step: "program", version: 1, title: "MBG Tezli YL", updated_at: "2026-12-24T10:00:00", summary: {} };
const draft = () => DraftOut.parse({ ...base, payload: newPayload(), validation: { draft_id: 7, version: 1, can_commit: false, summary: {}, counts: {} } });

function mount(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrap = (x: React.ReactNode) => (
    <QueryClientProvider client={qc}>
      <I18nProvider initialLocale="tr">{x}</I18nProvider>
    </QueryClientProvider>
  );
  const view = render(wrap(ui));
  return { go: (x: React.ReactNode) => view.rerender(wrap(x)) };
}

describe("R18 ADM-007 İleri on a phone", () => {
  it("the page is at least as tall as the screen and the footer takes the rest, so a short step keeps it at the bottom", async () => {
    vi.spyOn(draftsApi, "get").mockImplementation(async () => draft());
    mount(<ProgramWizard draftId={7} />);
    const bar = (await screen.findByTestId("wizard-next")).parentElement!;
    expect(bar.className).toMatch(/max-lg:sticky.*max-lg:mt-auto/);
    expect(bar.parentElement).toBe(screen.getByTestId("wizard-step"));
    expect(screen.getByTestId("wizard-step").parentElement).toHaveClass("max-lg:flex-1");
    expect(screen.getByTestId("program-wizard").className).toContain("max-lg:min-h-[calc(100dvh-");
  });
});

describe("opening a programme draft (#141)", () => {
  beforeEach(() => {
    nav.push.mockReset();
    vi.spyOn(draftsApi, "get").mockImplementation(async () => draft());
    vi.spyOn(draftsApi, "list").mockResolvedValue({ items: [], total: 0 } as never);
  });

  it("'Başla' keeps the focus while it creates the draft, then the step heading takes it, with a ring", async () => {
    let created: (d: DraftOut) => void = () => undefined;
    vi.spyOn(draftsApi, "create").mockImplementation(() => new Promise((ok) => (created = ok)));
    const user = userEvent.setup();
    const { go } = mount(<ProgramWizard />);
    const start = await screen.findByTestId("wizard-start");
    start.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(start).toHaveAttribute("aria-busy", "true"));
    expect(start).toHaveFocus();
    created(draft());
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/programs/new/7?step=program"));
    go(<ProgramWizard draftId={7} />);
    const heading = await screen.findByRole("heading", { level: 2, name: /^1\. / });
    expect(heading).toHaveAttribute("id", "wizard-step-title");
    await waitFor(() => expect(heading).toHaveFocus());
    expect(heading).toHaveClass("focus-visible:outline-2");
  });

  it("'Devam et' on a draft does the same", async () => {
    vi.spyOn(draftsApi, "list").mockResolvedValue({ items: [DraftListItem.parse({ ...base, term_code: "2027-BAHAR" })], total: 1 } as never);
    const { go } = mount(<ProgramWizard />);
    const open = (await screen.findAllByTestId("draft-open"))[0]!;
    open.addEventListener("click", (e) => e.preventDefault());
    await userEvent.click(open);
    go(<ProgramWizard draftId={7} />);
    await waitFor(() => expect(document.activeElement?.id).toBe("wizard-step-title"));
  });

  it("a draft opened by its address leaves the focus alone", async () => {
    mount(<ProgramWizard draftId={7} />);
    await screen.findByTestId("wizard-step");
    expect(document.body).toHaveFocus();
  });
});
