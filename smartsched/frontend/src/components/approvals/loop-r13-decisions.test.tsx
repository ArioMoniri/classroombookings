/**
 * FLT round 13, what each side sees after a decision: #311 (every free room, one decision for a submission), #312 (ask
 * for the suggested room), #313 (a refused withdrawal shows the real state), #315 (who competes), #316 (P3, not P3–P3),
 * #319 ("Derslik kapalı"), #320 (the phone drawer).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dateFormatter } from "@/components/bookings/date-format";
import { HttpError } from "@/lib/api/client";
import { I18nProvider } from "@/lib/i18n/provider";

type Call = { path: string; body?: unknown; query?: unknown };
const state = vi.hoisted(() => ({ rows: [] as unknown[], detail: {} as Record<string, unknown>, rooms: [] as unknown[], calls: [] as unknown[], post: (() => ({})) as (c: { path: string; body?: unknown }) => unknown, phone: false }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("request=5"), usePathname: () => "/approvals", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/permissions", async (orig) => ({ ...(await orig<typeof import("@/lib/permissions")>()), usePermissions: () => ({ loading: false, can: () => true }) }));
vi.mock("@/components/bookings/use-is-phone", () => ({ useIsPhone: () => state.phone }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), message: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api/client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/client")>()),
  request: async (path: string, opts: { method?: string; body?: unknown; query?: unknown } = {}) => {
    if (opts.method === "POST") {
      state.calls.push({ path, body: opts.body });
      return state.post({ path, body: opts.body });
    }
    if (path === "/approvals/mine" || path === "/approvals/inbox") return state.rows;
    if (/^\/approvals\/\d+\/rooms$/.test(path)) {
      state.calls.push({ path, query: opts.query });
      return { rooms: state.rooms };
    }
    const one = /^\/approvals\/(\d+)$/.exec(path);
    if (one && state.detail[one[1]!]) return state.detail[one[1]!];
    if (path === "/org/settings") return { name: "Üniversite", approval_mode: "all" };
    throw new Error(`unexpected ${opts.method ?? "GET"} ${path}`);
  },
}));

import { toast } from "sonner";
import { ApprovalsView } from "./approvals-view";
import { alreadyAsked, periodCodes, rivalRows, roomMatches, submissionSuggestions } from "./approvals-model";
import { MyRequests } from "./my-requests";

const slot = (id: number, p: number, extra: Record<string, unknown> = {}) => ({ id, date: "2027-02-08", start_period: p, end_period: p, period_name: `P${p}`, time_start: "10:10", time_end: "10:50", status: "PENDING", room_id: 11, room_name: "A 206", headcount: 40, ...extra });
const req = (id: number, p: number, extra: Record<string, unknown> = {}) => ({ id, status: "PENDING", step: 1, steps: 1, room_id: 11, room_name: "A 206", requester_name: "P. T.", requested_at: "2027-02-01T08:00:00", bookings: [slot(id * 10, p)], decisions: [], approvers: [{ id: 1, name: "O. Y." }], competing: [], ...extra });
const room = (i: number, extra: Record<string, unknown> = {}) => ({ room_id: 100 + i, code: `B${200 + i}`, name: `B ${200 + i}`, building: "B Blok", capacity: 40 + i, fits: true, requestable: true, ...extra });
const posts = () => (state.calls as Call[]).filter((c) => !c.path.endsWith("/rooms"));

function wrap(ui: React.ReactNode) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <I18nProvider initialLocale="tr">{ui}</I18nProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
const mine = () => wrap(<MyRequests fmt={dateFormatter(null, "tr")} />);

beforeEach(() => {
  state.calls = [];
  state.detail = {};
  state.rows = [];
  state.phone = false;
  state.rooms = Array.from({ length: 23 }, (_, i) => room(i));
  state.post = () => ({});
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.error).mockReset();
});

describe("#311: another room", () => {
  const open = async () => {
    const group = [req(5, 3, { group_id: 9 }), req(6, 4, { group_id: 9 })];
    state.rows = group;
    state.detail = { 5: { ...group[0], group }, 6: { ...group[1], group } };
    state.post = () => ({ group_id: 9, status: "REJECTED", requests: group });
    const user = wrap(<ApprovalsView />);
    await user.click(await screen.findByTestId("approval-other-room"));
    return { user, box: await screen.findByTestId("approval-other-rooms") };
  };

  it("lists every free room behind one button and finds one by its name", async () => {
    const { user, box } = await open();
    await waitFor(() => expect(within(box).getByTestId("other-room-count")).toHaveTextContent("23 boş derslik"));
    expect(within(box).getAllByRole("listitem")).toHaveLength(8);
    await user.click(within(box).getByTestId("other-room-more"));
    expect(within(box).getAllByRole("listitem")).toHaveLength(23);
    await user.type(within(box).getByRole("searchbox", { name: "Derslik ara" }), "b222");
    expect(within(box).getAllByRole("listitem")).toHaveLength(1);
    expect(within(box).getByTestId("other-room-B222")).toBeInTheDocument();
  });

  it("rejects the whole submission with one suggestion, in one decision", async () => {
    const { user, box } = await open();
    await user.click(await within(box).findByTestId("suggest-B200"));
    const dialog = await screen.findByTestId("reject-dialog");
    expect(dialog).toHaveTextContent("2 ders saatinin hepsini reddet");
    expect(dialog).toHaveTextContent("Bunun yerine önerilecek derslik: B 200");
    await user.click(within(dialog).getByRole("radio", { name: "Kapasite yetersiz" }));
    await user.type(within(dialog).getByRole("textbox"), "Küçük kalıyor");
    await user.click(within(dialog).getByRole("button", { name: "2 saatin hepsini reddet" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0]).toMatchObject({ path: "/approvals/groups/9/decide", body: { decision: "reject", reason_code: "capacity", alternative: { room_id: 100 } } });
  });

  it("approves the whole submission in another room, and does not suggest a room the requester cannot have", async () => {
    state.rooms = [room(0), room(1, { requestable: false })];
    const { user, box } = await open();
    const closed = await within(box).findByTestId("other-room-B201");
    expect(closed).toHaveTextContent("Talep eden bu dersliği isteyemez");
    expect(within(box).queryByTestId("suggest-B201")).toBeNull();
    await user.click(within(box).getByTestId("approve-in-B200"));
    await waitFor(() => expect(posts()[0]).toMatchObject({ path: "/approvals/groups/9/decide", body: { decision: "approve", alternative: { room_id: 100 } } }));
  });

  it("matches a room without regard to case, accents and spaces", () => {
    const x = { code: "A206", name: "A 206", building: "Şişli" };
    expect(["a 206", "A206", "sisli", "ŞİŞLİ", ""].map((q) => roomMatches(x, q))).toEqual([true, true, true, true, true]);
    expect(roomMatches(x, "B1")).toBe(false);
  });
});

describe("#312: the suggested room", () => {
  const suggestion = (p: number) => ({ room_id: 77, room_name: "A 309", date: "2027-02-08", start_period: p, end_period: p });
  const rejected = (id: number, p: number) => req(id, p, { status: "REJECTED", group_id: 9, reason_code: "capacity", suggestion: suggestion(p), bookings: [slot(id * 10, p, { status: "REJECTED" })] });

  it("asks for exactly that room with one button, the submission's periods together", async () => {
    state.rows = [rejected(5, 3), rejected(6, 4)];
    state.post = () => ({ status: "PENDING", request_ids: [12, 13], bookings: [] });
    const user = mine();
    const box = await screen.findByTestId("request-suggestions");
    expect(box).toHaveTextContent(`A 309${dateFormatter(null, "tr").weekday("2027-02-08")} · `); // R20 NAI-007: the card's own date style
    expect(box).toHaveTextContent("A 309");
    expect(box).toHaveTextContent("P3–P4");
    await user.click(within(box).getByRole("button", { name: "A 309 dersliğini iste" }));
    await waitFor(() => expect(posts()).toEqual([{ path: "/approvals/5/request-suggestion", body: { room_id: 77 } }]));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("A 309 için talebiniz gönderildi."));
  });

  it("says so when the room is taken by now and offers the rooms that are free", async () => {
    state.rows = [rejected(5, 3)];
    state.post = () => {
      throw new HttpError(409, "conflict", { code: "suggestion_taken", message: "taken", message_tr: "A 309 artık boş değil: 08.02.2027 3. ders 10:10-10:50.", alternatives: [{ room_id: 78, name: "A 310" }] });
    };
    const user = mine();
    await user.click(await screen.findByTestId("ask-suggested-77"));
    const alert = await screen.findByTestId("suggestion-problem");
    expect(alert).toHaveTextContent("A 309 artık boş değil");
    state.post = () => ({ status: "PENDING", request_ids: [12] });
    await user.click(within(alert).getByRole("button", { name: "A 310 dersliğini iste" }));
    await waitFor(() => expect(posts().at(-1)).toEqual({ path: "/approvals/5/request-suggestion", body: { room_id: 78 } }));
  });

  it("shows the state instead of the button once the person asked for it", async () => {
    state.rows = [rejected(5, 3), req(20, 3, { room_id: 77, room_name: "A 309", bookings: [slot(200, 3, { room_id: 77, room_name: "A 309" })] })];
    mine();
    expect(await screen.findByTestId("suggested-state-77")).toHaveTextContent("Talebiniz bekliyor");
    expect(screen.queryByTestId("ask-suggested-77")).toBeNull();
  });

  it("reads the rooms the service found with the request's own time", () => {
    const own = req(5, 3, { status: "REJECTED", suggestion: { alternatives: [{ room_id: 78, name: "A 310" }] } });
    const [s] = submissionSuggestions([own] as never);
    expect(s).toMatchObject({ requestId: 5, roomId: 78, name: "A 310", date: "2027-02-08", start: 3, end: 3, byApprover: false });
    expect(alreadyAsked([], s!)).toBeNull();
  });
});

describe("#313: the administrator was faster", () => {
  it("closes the question and shows the state the request has", async () => {
    state.rows = [req(5, 3)];
    state.post = () => {
      state.rows = [req(5, 3, { status: "APPROVED", bookings: [slot(50, 3, { status: "BOOKED" })] })];
      throw new HttpError(409, "conflict", { code: "not_pending", message: "approved", message_tr: "Bu talep zaten onaylanmış." });
    };
    const user = mine();
    await user.click(await screen.findByRole("button", { name: "Talebi geri çek" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Talebi geri çek" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(toast.error).toHaveBeenCalledWith("Bu talep zaten onaylanmış.");
    expect(document.querySelector('[data-request-id="5"] [data-status]')).toHaveTextContent("Onaylandı");
  });

  it("keeps the question open for a second try when the server failed", async () => {
    state.rows = [req(5, 3)];
    state.post = () => {
      throw new HttpError(503, "down", null);
    };
    const user = mine();
    await user.click(await screen.findByRole("button", { name: "Talebi geri çek" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Talebi geri çek" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});

describe("#315, #319, #320: the approver's drawer", () => {
  const rival = (id: number, p: number) => ({ id, group_id: 4, requester_name: "M. O.", requested_at: "2027-02-01T09:12:00", notes: "Seminer", bookings: [{ date: "2027-02-08", start_period: p, end_period: p }] });
  const show = () => {
    state.rows = [req(5, 3)];
    state.detail = { 5: req(5, 3, { competing: [7, 8], competing_requests: [rival(7, 3), rival(8, 4)] }) };
    return wrap(<ApprovalsView />);
  };

  it("names who competes, for what and when, one row per submission", async () => {
    show();
    const box = await screen.findByTestId("approval-competing");
    expect(within(box).getAllByRole("listitem")).toHaveLength(1);
    for (const x of ["M. O.", "Seminer", "P3–P4", "istedi"]) expect(box).toHaveTextContent(x);
    expect(box).not.toHaveTextContent("#7");
    expect(within(box).getByRole("button", { name: "M. O. talebini aç" })).toBeInTheDocument();
    expect(rivalRows([rival(7, 3), rival(8, 4)])).toHaveLength(1);
  });

  it("offers 'Derslik kapalı' among the reasons", async () => {
    const user = show();
    await screen.findByTestId("approval-competing"); // the request is known: the decision buttons act
    await waitFor(() => expect(screen.getByTestId("approval-reject")).not.toHaveAttribute("aria-disabled", "true"));
    await user.click(screen.getByTestId("approval-reject"));
    expect(within(await screen.findByTestId("reject-dialog")).getByRole("radio", { name: "Derslik kapalı" })).toBeInTheDocument();
  });

  it("gives the side question a row of its own on a phone, so the two decisions share one", async () => {
    state.phone = true;
    show();
    const other = await screen.findByTestId("approval-other-room");
    expect(other).toHaveClass("order-first", "w-full");
    expect(screen.getByTestId("approval-reject")).toHaveClass("flex-1");
    expect(screen.getByTestId("approval-approve")).toHaveClass("flex-1");
  });
});

it("#316: one period reads P3, a range P3–P4", () => {
  expect([periodCodes(3, 3), periodCodes(3, 4)]).toEqual(["P3", "P3–P4"]);
});
