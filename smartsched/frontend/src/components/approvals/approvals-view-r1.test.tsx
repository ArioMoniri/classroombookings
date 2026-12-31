/**
 * Flow-loop round 1, approvals: #19 (toasts name room and date · period), #20 (the empty inbox says where requests
 * come from, with a link to the rules), #25 (no decision until the inbox is known).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const state = vi.hoisted(() => ({
  rows: [] as unknown[],
  inboxGate: null as null | Promise<unknown>,
  detailGate: null as null | Promise<unknown>,
  decided: [] as { path: string; body: unknown }[],
  approvalMode: "all" as "all" | "rules",
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("request=5"), usePathname: () => "/approvals", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/permissions", async (orig) => ({ ...(await orig<typeof import("@/lib/permissions")>()), usePermissions: () => ({ loading: false, can: () => true }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), message: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  request: async (path: string, opts: { method?: string; body?: unknown } = {}) => {
    if (path === "/approvals/inbox") {
      if (state.inboxGate) await state.inboxGate;
      return state.rows;
    }
    if (path === "/approvals/5") {
      if (state.detailGate) await state.detailGate;
      return request5;
    }
    if (path === "/approvals/6") return request6;
    if (path === "/org/settings") return { name: "Üniversite", approval_mode: state.approvalMode };
    if (/^\/approvals\/\d+\/decide$/.test(path) && opts.method === "POST") {
      state.decided.push({ path, body: opts.body });
      return { ...request5, status: "APPROVED", bookings: request5.bookings.map((b) => ({ ...b, status: "BOOKED" })) };
    }
    throw new Error(`unexpected ${opts.method ?? "GET"} ${path}`);
  },
}));

import { toast } from "sonner";
import { ApprovalsView } from "./approvals-view";

const request5 = {
  id: 5,
  status: "PENDING",
  step: 1,
  steps: 1,
  room_id: 11,
  room_name: "A 207",
  requester_name: "P. T.",
  requested_at: "2027-02-01T08:00:00",
  bookings: [
    { id: 51, date: "2027-02-04", start_period: 3, end_period: 3, period_name: "P3", time_start: "10:30", time_end: "11:10", status: "PENDING", room_id: 11, room_name: "A 207" },
    { id: 52, date: "2027-02-04", start_period: 4, end_period: 4, period_name: "P4", time_start: "11:20", time_end: "12:00", status: "PENDING", room_id: 11, room_name: "A 207" },
  ],
  decisions: [],
  approvers: [{ id: 1, name: "O. Y." }],
  competing: [],
};

const request6 = { ...request5, id: 6, room_id: 12, room_name: "B 201", bookings: [{ ...request5.bookings[0]!, id: 61, room_id: 12, room_name: "B 201" }] };

function renderView() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <ApprovalsView />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("approvals · flow-loop round 1", () => {
  beforeEach(() => {
    state.rows = [];
    state.inboxGate = null;
    state.detailGate = null;
    state.decided = [];
    state.approvalMode = "all";
    vi.mocked(toast.success).mockReset();
  });

  it("#20: the empty inbox names the mode and links to the rules (44 px on touch)", async () => {
    renderView();
    const empty = await screen.findByTestId("approvals-empty");
    expect(empty).toHaveTextContent("Sizi bekleyen talep yok.");
    await waitFor(() => expect(screen.getByTestId("approvals-empty-mode")).toHaveTextContent("“Her talep önce onaya” modunda tüm boş saat talepleri buraya düşer."));
    const link = screen.getByTestId("approvals-empty-rules");
    expect(link).toHaveAttribute("href", "/admin/booking-rules");
    expect(link.className).toContain("pointer-coarse:min-h-11");
  });

  // before the other deciding tests: focusAfter watches for 2 s, so a decision made there could move the focus here
  it("#142: after a keyboard decision the next request's title has the focus and draws the ring", async () => {
    state.rows = [request5, request6];
    const user = userEvent.setup();
    renderView();
    await waitFor(() => expect(screen.getByTestId("approval-approve")).not.toHaveAttribute("aria-disabled", "true"));
    await user.keyboard("a");
    await waitFor(() => expect(state.decided).toHaveLength(1));
    await waitFor(() => expect(document.querySelector("[data-approval-title]")).toHaveTextContent("B 201"));
    const title = document.querySelector<HTMLElement>("[data-approval-title]")!;
    await waitFor(() => expect(title).toHaveFocus());
    // focus-visible only: a pointer click on the title draws nothing
    expect(title).toHaveClass("focus-visible:outline-2", "focus-visible:outline-solid", "focus-visible:outline-(--focus)");
  });

  it("#19: the approve toast names room and date · periods", async () => {
    state.rows = [request5];
    const user = userEvent.setup();
    renderView();
    // #25: the gated footer of the loading state is replaced by the loaded one, so re-query the button
    await screen.findByTestId("approval-approve");
    await waitFor(() => expect(screen.getByTestId("approval-approve")).not.toHaveAttribute("aria-disabled", "true"));
    await user.click(screen.getByTestId("approval-approve"));
    await waitFor(() => expect(state.decided).toHaveLength(1));
    expect(vi.mocked(toast.success)).toHaveBeenCalledWith(expect.stringMatching(/^Onaylandı: A 207 · 4 Şub P3–P4\.$/u));
    expect(vi.mocked(toast.success).mock.calls[0]![0]).toMatch(/A \d{3} · \d{1,2} \p{L}+ P\d/u);
  });

  it("#25: while the inbox still loads the decision buttons are aria-disabled and a click sends nothing", async () => {
    let release!: () => void;
    state.inboxGate = new Promise<void>((res) => (release = res));
    state.rows = [request5];
    const user = userEvent.setup();
    renderView();
    const approve = await screen.findByTestId("approval-approve");
    expect(approve).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("approval-reject")).toHaveAttribute("aria-disabled", "true");
    await user.click(approve);
    expect(state.decided).toHaveLength(0);
    release();
    await waitFor(() => expect(screen.getByTestId("approval-approve")).not.toHaveAttribute("aria-disabled", "true"));
    await user.click(screen.getByTestId("approval-approve"));
    await waitFor(() => expect(state.decided).toHaveLength(1));
  });

  // FL-R3-ADM-018 (round 3 re-test): the inbox was known, the request detail was not; the footer appeared only with the
  // detail, so an auto-waiting check (or a tap right as it landed) found "Onayla" enabled next to "Yükleniyor…"
  it("#25: while the request detail still loads the drawer says Yükleniyor…, Onayla / Reddet are aria-disabled and a click sends nothing", async () => {
    let release!: () => void;
    state.detailGate = new Promise<void>((res) => (release = res));
    state.rows = [request5];
    const user = userEvent.setup();
    renderView();
    const approve = await screen.findByTestId("approval-approve");
    const drawer = screen.getByTestId("approval-drawer");
    expect(drawer).toHaveTextContent("Yükleniyor…");
    expect(approve).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("approval-reject")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("approval-footer")).toHaveAttribute("aria-busy", "true");
    await user.click(approve);
    await user.keyboard("a");
    expect(state.decided).toHaveLength(0);
    release();
    await waitFor(() => expect(screen.getByTestId("approval-approve")).not.toHaveAttribute("aria-disabled", "true"));
    expect(drawer).not.toHaveTextContent("Yükleniyor…");
    await user.click(screen.getByTestId("approval-approve"));
    await waitFor(() => expect(state.decided).toHaveLength(1));
  });
});

describe("W3E-17: single dates of a series", () => {
  const series = { ...request5, bookings: ["2027-02-04", "2027-02-11", "2027-02-18"].map((date, i) => ({ ...request5.bookings[0]!, id: 70 + i, date })) };
  const plain = request5.bookings;
  beforeEach(() => {
    state.rows = [];
    state.decided = [];
    request5.bookings = series.bookings;
  });
  afterEach(() => {
    request5.bookings = plain;
  });

  it("refuses one date with a reason and leaves the rest open", async () => {
    renderView();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId("approval-reject-2027-02-11"));
    const dialog = await screen.findByTestId("reject-dialog");
    expect(dialog).toHaveTextContent("tarihini reddet");
    expect(dialog).toHaveTextContent("diğerleri onay beklemeye devam eder");
    await user.click(within(dialog).getByRole("radio", { name: "Kapasite yetersiz" }));
    const text = within(dialog).getByTestId("reject-text");
    await user.click(text);
    await waitFor(() => expect(text).toHaveFocus()); // the dialog places its first focus a tick after it opens
    fireEvent.change(text, { target: { value: "60 kişi sığmaz" } });
    await user.click(within(dialog).getByTestId("reject-confirm"));
    await waitFor(() => expect(state.decided).toHaveLength(1));
    expect(state.decided[0]!.body).toMatchObject({ decision: "reject", instances: ["2027-02-11"], reason_code: "capacity", reason: "60 kişi sığmaz" });
    await waitFor(() => expect(screen.queryByTestId("reject-dialog")).toBeNull());
    expect(screen.getByTestId("approval-instances")).toBeInTheDocument();
  });

  it("approves only the ticked dates", async () => {
    renderView();
    const user = userEvent.setup();
    const dates = await screen.findByTestId("approval-instances");
    await user.click(within(dates).getAllByRole("checkbox")[2]!);
    await user.click(screen.getByTestId("approval-approve"));
    await waitFor(() => expect(state.decided).toHaveLength(1));
    expect(state.decided[0]!.body).toMatchObject({ decision: "approve", instances: ["2027-02-04", "2027-02-11"] });
  });
});

describe("R17 NAI-004: a submission that was withdrawn", () => {
  it("asks for no decision", async () => {
    const plain = { ...request5 };
    Object.assign(request5, { status: "WITHDRAWN", group_id: 9 });
    state.rows = [request5, { ...request5, id: 6 }];
    renderView();
    const bar = await screen.findByTestId("approval-group-bar");
    expect(bar).toHaveTextContent("Tek talep: 2 ders saati.");
    expect(bar).not.toHaveTextContent("karara bağlayın");
    delete (request5 as { group_id?: number }).group_id;
    Object.assign(request5, plain);
  });
});
