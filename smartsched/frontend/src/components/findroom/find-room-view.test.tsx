/**
 * FLT R2 (#33, #35, #36, #37) on /find-room: the form never pins the current term on a dated search, a 409 `calendar`
 * marks the date field with the server's sentence, result cards link to the room page, the phone filters sheet keeps
 * the "Ders saati" pick and only applies, and a head count above every room lists the largest rooms with a split hint.
 * jsdom: the DOM and the request bodies, not the layout (the 390 px probe measures the boxes).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/client";
import { I18nProvider } from "@/lib/i18n/provider";

const media = vi.hoisted(() => ({ compact: false }));
vi.mock("@/components/bookings/use-is-phone", () => ({ useIsPhone: () => media.compact, useIsCompact: () => media.compact }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(api.url), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/find-room" }));
vi.mock("@/lib/use-hydrated", () => ({ useHydrated: () => true }));
vi.mock("@/components/bookings/use-slot-display", () => ({ useSlotDisplay: () => ({ display: { first_period: null, last_period: null, hide: [], label: "period" }, ready: true }) }));
vi.mock("@/lib/api/booking-policies", async (orig) => ({ ...(await orig<typeof import("@/lib/api/booking-policies")>()), useApprovalFirst: () => false }));
vi.mock("@/components/policies/policy-why", () => ({ PolicyWhy: () => null }));
vi.mock("./peak-chip", () => ({ PeakChip: () => null }));
vi.mock("@/components/bookings/book-sheet", () => ({ BookSheet: () => null }));
vi.mock("@/components/bookings/use-booking-format", async (orig) => ({
  ...(await orig<typeof import("@/components/bookings/use-booking-format")>()),
  useProfileLanguage: () => undefined,
}));

const api = vi.hoisted(() => ({
  search: vi.fn(),
  url: "",
  dates: { data: { today: "2026-12-23", next_open: "2026-12-23", dates: [] } } as { data?: unknown; isError?: boolean },
  datesQuery: vi.fn(),
  gridQuery: vi.fn(),
  ctx: { current_term_id: 2, sessions: [{ id: 2, code: "2026-GUZ", name: "2026 Güz", start: "2026-09-21", end: "2026-12-27", is_current: true, is_selectable: true }, { id: 4, code: "2027-BAHAR", name: "2027 Bahar", start: "2027-02-01", end: "2027-06-15", is_current: false, is_selectable: true }], permissions: ["room.view", "book_single.create"] },
}));
vi.mock("@/lib/api/crbs", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/crbs")>()),
  useBookingContext: () => ({ isSuccess: true, data: api.ctx }),
  useBookingDates: (q: unknown) => (api.datesQuery(q), api.dates),
  useBookingGrid: (q: unknown) => (api.gridQuery(q), { data: undefined }),
  useCrbsMe: () => ({ data: undefined }),
  useOrgI18n: () => ({ data: undefined }),
  useProfile: () => ({ data: undefined }),
  crbs: { bookings: { rooms: async () => [{ id: 5, code: "A105", name: "A 105", building: "A", room_group_id: 1 }], room: async () => ({ id: 5, room_group_id: 1 }), grid: async () => ({ periods: [], slots: [] }) } },
}));
vi.mock("@/lib/api/wave1", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/wave1")>()),
  useFacets: () => ({ data: [{ id: 1, name: "Bilgisayar laboratuvarı", type: "x", kind: "BOOLEAN", options: [], filterable: true, public: true, counts: { true: 4 } }] }),
  useRecentSearches: () => ({ data: [] }),
  useMyRequests: () => ({ data: [] }),
  wave1: { find: { search: (q: unknown) => api.search(q) } },
}));

vi.mock("./find-room-model", async (orig) => {
  const real = await orig<typeof import("./find-room-model")>();
  return { ...real, buildingLabel: vi.fn(real.buildingLabel) };
});

import { buildingLabel } from "./find-room-model";
import { FindRoomView } from "./find-room-view";

const row = (code: string, name: string, room_id: number, capacity: number, status: string, action = "book") => ({
  room_id, code, name, building: "A", capacity, status, action, rank: 1, reason: { tr: "", en: "" }, reasons: [], features: [], start_period: 7, end_period: 8, free_dates: 1, open_dates: 1, period_ids: [], period_id: null,
});
const ok = (results: unknown[], extra: Record<string, unknown> = {}) => ({
  term_id: 4, slots: [{ date: "2027-02-04", start_period: 7, end_period: 8 }], closed_dates: [], results, alternatives: [],
  summary: { rooms: results.length, free: results.filter((r) => (r as { status: string }).status === "free").length, dates: 1, open_dates: 1, text_tr: `${results.length} boş derslik · 1/1 tarih açık`, text_en: "x" }, ...extra,
});

function mount(locale: "tr" | "en" = "tr") {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale={locale}><FindRoomView /></I18nProvider>
    </QueryClientProvider>,
  );
  return user;
}

describe("FL-R14 an exam search says what it left out", () => {
  it("rooms too small and rooms without an exam capacity are counted; a full fit says nothing", async () => {
    api.url = "date=2027-02-04&headcount=60&purpose=exam";
    const answer = ok([row("A105", "A 105", 5, 80, "free")]);
    api.search.mockResolvedValueOnce({ ...answer, summary: { ...answer.summary, left_out: { too_small: 12, no_exam_capacity: 29 } } });
    const user = mount();
    await user.click(await screen.findByTestId("fr-search"));
    expect(await screen.findByTestId("fr-left-out")).toHaveTextContent("Listede olmayanlar: 12 dersliğin sınav kapasitesi yetmiyor, 29 dersliğin sınav kapasitesi girilmemiş.");
    api.search.mockResolvedValueOnce({ ...answer, summary: { ...answer.summary, left_out: { too_small: 0, no_exam_capacity: 0 } } });
    await user.click(screen.getByTestId("fr-search"));
    await waitFor(() => expect(screen.queryByTestId("fr-left-out")).toBeNull());
  });
});

describe("R18 NAI-002 Back and a reload keep the search", () => {
  const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = (c: QueryClient) => render(<QueryClientProvider client={c}><I18nProvider initialLocale="tr"><FindRoomView /></I18nProvider></QueryClientProvider>);
  beforeEach(() => {
    window.history.replaceState(null, "", "/find-room");
    api.search.mockReset();
  });

  it("the search goes into the address; coming back shows its rooms at once and asks again", async () => {
    api.url = "";
    api.search.mockResolvedValueOnce(ok([row("A105", "A 105", 5, 80, "free")]));
    const c = client();
    const user = userEvent.setup();
    const first = page(c);
    await user.type(await screen.findByTestId("fr-headcount"), "42");
    await user.click(screen.getByTestId("fr-search"));
    await screen.findByTestId("fr-room-A105");
    expect(new URLSearchParams(window.location.search).get("headcount")).toBe("42");
    const asked = api.search.mock.calls[0]![0];
    first.unmount();

    api.url = window.location.search.slice(1);
    api.search.mockReturnValueOnce(new Promise(() => undefined)); // the second answer is slow
    page(c);
    expect(screen.getByTestId("fr-headcount")).toHaveValue(42);
    expect(screen.getByTestId("fr-room-A105")).toBeInTheDocument();
    await waitFor(() => expect(api.search).toHaveBeenCalledTimes(2));
    expect(api.search.mock.calls[1]![0]).toEqual(asked);
  });

  it("a reload searches again; a link with a date only fills in the form", async () => {
    api.search.mockResolvedValue(ok([row("A105", "A 105", 5, 80, "free")]));
    api.url = "date=2027-02-04&start=7&end=8&headcount=12&include_busy=true";
    const { unmount } = page(client());
    expect(await screen.findByTestId("fr-room-A105")).toBeInTheDocument();
    expect(api.search.mock.calls[0]![0]).toMatchObject({ date: "2027-02-04", start: 7, end: 8, headcount: 12, include_busy: true });
    unmount();
    api.search.mockClear();
    api.url = "date=2027-02-04&headcount=60";
    page(client());
    await screen.findByTestId("fr-search");
    expect(api.search).not.toHaveBeenCalled();
  });
});

describe("W3E-23 a full slot can be waited for", () => {
  it("a busy room and a search without a free room have the button; several dates do not", async () => {
    api.url = "date=2027-02-04&headcount=40";
    api.search.mockResolvedValueOnce(ok([row("A105", "A 105", 5, 60, "busy", "none")], { duration_periods: 2 }));
    const user = mount();
    await user.click(await screen.findByTestId("fr-search"));
    expect(within(await screen.findByTestId("fr-none")).getByRole("button", { name: "Boşalırsa haber ver" })).toBeInTheDocument();
    const fold = screen.getByTestId<HTMLDetailsElement>("fr-others");
    fold.open = true;
    fireEvent(fold, new Event("toggle"));
    expect(within(await screen.findByTestId("fr-room-A105")).getByTestId("wait-join")).toHaveAccessibleName("Boşalırsa haber ver: A 105");
    const days = ["2027-02-04", "2027-02-11"].map((date) => ({ date, start_period: 7, end_period: 8 }));
    api.search.mockResolvedValueOnce(ok([row("A105", "A 105", 5, 60, "busy", "none")], { duration_periods: 2, slots: days }));
    await user.click(screen.getByTestId("fr-search"));
    await waitFor(() => expect(screen.queryByTestId("wait-join")).toBeNull());
  });
});

describe("round 11: why nothing can be booked", () => {
  it("#276: a closed day names the reason, offers no wait and searches the next open day", async () => {
    api.url = "date=2027-02-08";
    const label = { tr: "Kapalı: Bakım", en: "Closed: Maintenance" };
    api.search.mockResolvedValueOnce(ok([], { slots: [], closed_dates: [{ date: "2027-02-08", reason: "blackout", label }], next_open: "2027-02-10", waitable: false }));
    const user = mount();
    await user.click(await screen.findByTestId("fr-search"));
    expect(await screen.findByTestId("fr-closed")).toHaveTextContent("Kapalı: Bakım");
    expect(screen.queryByTestId("wait-join")).toBeNull();
    expect(screen.queryByText("Bu arama için boş derslik yok.")).toBeNull();
    api.search.mockResolvedValueOnce(ok([row("A105", "A 105", 5, 60, "free")]));
    await user.click(screen.getByTestId("fr-next-open"));
    await waitFor(() => expect(api.search).toHaveBeenCalledTimes(2));
    expect(api.search.mock.calls[1]![0]).toMatchObject({ date: "2027-02-10" });
  });

  it("#277: hours a rule closes name the rule and offer no wait", async () => {
    api.url = "date=2027-02-04";
    api.search.mockResolvedValueOnce(ok([], { duration_periods: 2, waitable: false, blocked: { tr: "Perşembe 18:00-23:00 arası rezervasyon yapılmaz", en: "x", rule: "quiet_hours", rooms: 12 } }));
    const user = mount();
    await user.click(await screen.findByTestId("fr-search"));
    expect(await screen.findByTestId("fr-blocked")).toHaveTextContent("Perşembe 18:00-23:00 arası rezervasyon yapılmaz");
    expect(screen.queryByTestId("wait-join")).toBeNull();
  });
});

beforeEach(() => {
  media.compact = false;
  api.search.mockReset();
  api.url = "";
  api.dates = { data: { today: "2026-12-23", next_open: "2026-12-23", dates: [] } };
  api.datesQuery.mockClear();
  api.gridQuery.mockClear();
});

async function pickBaharDate() {
  const date = screen.getByTestId("fr-date");
  fireEvent.change(date, { target: { value: "04.02.2027" } });
  fireEvent.blur(date);
  await waitFor(() => expect(date).toHaveAttribute("data-value", "2027-02-04"));
}

describe("#153 the date before the booking clock has answered", () => {
  const tree = (qc: QueryClient) => (
    <QueryClientProvider client={qc}>
      <I18nProvider initialLocale="tr"><FindRoomView /></I18nProvider>
    </QueryClientProvider>
  );
  const late = { data: { today: "2026-12-23", next_open: "2026-12-23", dates: [] } };

  it("stays empty (never an invented 01.01.2026), then shows today", () => {
    api.dates = { data: undefined };
    const qc = new QueryClient();
    const { rerender } = render(tree(qc));
    expect(screen.getByTestId("fr-date")).toHaveValue("");
    api.dates = late;
    rerender(tree(qc));
    expect(screen.getByTestId("fr-date")).toHaveValue("23.12.2026");
  });

  it("shows the link's day from the first paint", () => {
    api.dates = { data: undefined };
    api.url = "date=2026-12-24";
    render(tree(new QueryClient()));
    expect(screen.getByTestId("fr-date")).toHaveValue("24.12.2026");
  });

  it("keeps a date the person typed before the clock answered", () => {
    api.dates = { data: undefined };
    const qc = new QueryClient();
    const { rerender } = render(tree(qc));
    fireEvent.change(screen.getByTestId("fr-date"), { target: { value: "24.12.2026" } });
    fireEvent.blur(screen.getByTestId("fr-date"));
    api.dates = late;
    rerender(tree(qc));
    expect(screen.getByTestId("fr-date")).toHaveValue("24.12.2026");
  });

  it("asks for the current term's dates, so the break between two terms still has a today", () => {
    render(tree(new QueryClient()));
    expect(api.datesQuery).toHaveBeenLastCalledWith({ term_id: 2 });
  });

  it("without the clock (a failed request) a typed date can still be searched", async () => {
    api.dates = { data: undefined, isError: true };
    render(tree(new QueryClient()));
    expect(screen.getByTestId("fr-search")).not.toHaveAttribute("aria-disabled", "true");
    expect(screen.getByTestId("fr-search")).toBeEnabled();
  });

  it("#152: on the term's last Saturday the periods come from a day inside the term", async () => {
    api.dates = { data: { today: "2026-12-26", next_open: null, dates: [] } };
    render(tree(new QueryClient()));
    expect(api.gridQuery).toHaveBeenLastCalledWith(expect.objectContaining({ date: "2026-12-25", term_id: 2 }));
  });
});

describe("#33 the term of a dated search", () => {
  it("sends no term_id for a date outside the current term; the result renders", async () => {
    api.search.mockResolvedValue(ok([row("A105", "A 105", 5, 60, "free"), row("A103", "A 103", 3, 47, "free")]));
    const user = mount();
    await pickBaharDate();
    await user.click(screen.getByTestId("fr-search"));
    await waitFor(() => expect(api.search).toHaveBeenCalledTimes(1));
    const body = api.search.mock.calls[0]![0] as Record<string, unknown>;
    expect(body.date).toBe("2027-02-04");
    expect("term_id" in body).toBe(false);
    expect(await screen.findByTestId("fr-summary")).toHaveTextContent("boş derslik");
  });

  it("a 409 calendar marks the date field with the server's sentence (no toast, sentence case)", async () => {
    api.search.mockRejectedValue(new HttpError(409, "Conflict", { detail: { code: "calendar", message: "04.02.2027 is outside every term", message_tr: "bu tarih için açık bir dönem yok" } }));
    const user = mount();
    await pickBaharDate();
    await user.click(screen.getByTestId("fr-search"));
    const err = await screen.findByTestId("fr-date-error");
    expect(err).toHaveTextContent("Bu tarih için açık bir dönem yok");
    expect(err).toHaveAttribute("role", "alert");
    expect(screen.getByTestId("fr-date")).toHaveAttribute("aria-describedby", "fr-date-error");
    // the input itself carries the state (DateField `invalid` prop), not a wrapper
    expect(screen.getByTestId("fr-date")).toHaveAttribute("aria-invalid", "true");
    // not a results-column error any more (the old "toast")
    expect(screen.queryByTestId("fr-results-error")).toBeNull();
    // the period selects are reachable by test id (R02-ACA-7)
    expect(screen.queryByTestId("fr-p1")).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Ders saati" }));
    expect(screen.getByTestId("fr-p1")).toHaveAttribute("id", "fr-p1");
    expect(screen.getByTestId("fr-p2")).toHaveAttribute("id", "fr-p2");
  });
});

describe("#35 result cards link to the room page", () => {
  it("the room code is a link to /rooms/{id}?date=<searched date> with an accessible name; hidden without room.view", async () => {
    api.search.mockResolvedValue(ok([row("A105", "A 105", 5, 60, "requestable", "request")], { alternatives: [{ kind: "time", room_id: 7, code: "B207", name: "B 207", dates: ["2027-02-04"], start_period: 9, end_period: 10, reason: { tr: "x", en: "x" }, period_ids: [], period_id: null }] }));
    const user = mount();
    await pickBaharDate();
    await user.click(screen.getByTestId("fr-search"));
    const card = await screen.findByTestId("fr-room-A105");
    const link = within(card).getByRole("link", { name: "A 105 sayfasını aç" });
    expect(link).toHaveAttribute("href", "/rooms/5?date=2027-02-04");
    expect(link.className).toMatch(/pointer-coarse:min-h-11/);
    // tab order: the title link comes before the primary action
    const primary = within(card).getByTestId("fr-reserve-A105");
    expect(link.compareDocumentPosition(primary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const alt = screen.getByTestId("fr-alt-B207");
    expect(within(alt).getByRole("link", { name: "B 207 sayfasını aç" })).toHaveAttribute("href", "/rooms/7?date=2027-02-04");
  });

  it("no link for a viewer without room.view or planning.view", async () => {
    api.ctx = { ...api.ctx, permissions: ["book_single.create"] };
    api.search.mockResolvedValue(ok([row("A105", "A 105", 5, 60, "free")]));
    const user = mount();
    await pickBaharDate();
    await user.click(screen.getByTestId("fr-search"));
    const card = await screen.findByTestId("fr-room-A105");
    expect(within(card).queryByRole("link")).toBeNull();
    expect(within(card).getByText("A 105")).toBeInTheDocument();
    api.ctx = { ...api.ctx, permissions: ["room.view", "book_single.create"] };
  });
});

describe("#36 the phone filters sheet", () => {
  it("keeps the Ders saati pick, holds the text field, and its button only applies (one search per Ara)", async () => {
    media.compact = true;
    api.search.mockResolvedValue(ok([]));
    const user = mount();
    await user.click(screen.getByRole("tab", { name: "Ders saati" }));
    fireEvent.change(screen.getByTestId("fr-p1"), { target: { value: "7" } });
    fireEvent.change(screen.getByTestId("fr-p2"), { target: { value: "8" } });
    await user.click(screen.getByTestId("fr-filters-open"));
    const sheet = await screen.findByTestId("fr-filters-sheet");
    await user.click(within(sheet).getByTestId("fr-feature-1"));
    const text = within(sheet).getByTestId("fr-text");
    expect(text).toBeVisible();
    await user.type(text, "yüzme havuzu");
    const apply = within(sheet).getByTestId("fr-filters-apply");
    expect(apply).toHaveTextContent("Uygula");
    expect(within(sheet).queryByTestId("fr-filters-search")).toBeNull();
    await user.click(apply);
    await waitFor(() => expect(screen.queryByTestId("fr-filters-sheet")).toBeNull());
    expect(api.search).not.toHaveBeenCalled();
    // the picks survived
    expect(screen.getByTestId("fr-p1")).toHaveValue("7");
    expect(screen.getByTestId("fr-p2")).toHaveValue("8");
    expect(screen.queryByTestId("fr-start")).toBeNull();
    expect(screen.getByTestId("fr-filters-open")).toHaveTextContent("Filtreler · 2");
    // one search from the page capsule, carrying the sheet's picks
    await user.click(screen.getByTestId("fr-search"));
    await waitFor(() => expect(api.search).toHaveBeenCalledTimes(1));
    expect(api.search.mock.calls[0]![0]).toMatchObject({ start: 7, end: 8, text: "yüzme havuzu", features: [{ field: 1 }] });
  });
});

describe("#37 a head count above every room", () => {
  it("lists the three largest too_small rows with capacities and the split hint", async () => {
    api.search.mockResolvedValue(ok([row("A101", "A 101", 1, 40, "too_small"), row("A204", "A 204", 11, 156, "too_small"), row("A105", "A 105", 5, 60, "too_small"), row("D9", "D 9", 9, 90, "too_small"), row("B1", "B 1", 2, 200, "busy")]));
    const user = mount();
    await pickBaharDate();
    fireEvent.change(screen.getByTestId("fr-headcount"), { target: { value: "200" } });
    await user.click(screen.getByTestId("fr-search"));
    const none = await screen.findByTestId("fr-none");
    expect(none).toHaveTextContent("Bu arama için boş derslik yok.");
    expect(none).toHaveTextContent("Bu saatte 200 kişilik boş derslik yok; grubu bölmeyi ya da başka bir ders saatini deneyin.");
    const rows = within(screen.getByTestId("fr-largest")).getAllByRole("listitem");
    expect(rows.map((r) => r.getAttribute("data-testid"))).toEqual(["fr-room-A204", "fr-room-D9", "fr-room-A105"]);
    expect(rows[0]).toHaveTextContent("156");
    expect(rows[0]).toHaveTextContent("Küçük");
    expect(within(rows[0]!).queryByTestId("fr-reserve-A204")).toBeNull();
  });
});

describe("#129 the server's own list of the largest rooms", () => {
  it("shows it although the search left every too_small row out of the results", async () => {
    const big = (code: string, name: string, room_id: number, capacity: number) => ({ room_id, code, name, building: "A", capacity, exam_capacity: 0, tags: [], status: "too_small", reason: { tr: `${capacity} kişilik`, en: `${capacity} seats` } });
    api.search.mockResolvedValue(ok([], { largest: [big("A204", "A 204", 11, 156), big("C201", "C 201", 12, 126)] }));
    const user = mount();
    await pickBaharDate();
    fireEvent.change(screen.getByTestId("fr-headcount"), { target: { value: "200" } });
    await user.click(screen.getByTestId("fr-search"));
    const rows = within(await screen.findByTestId("fr-largest")).getAllByRole("listitem");
    expect(rows.map((r) => r.getAttribute("data-testid"))).toEqual(["fr-room-A204", "fr-room-C201"]);
    expect(rows[0]).toHaveTextContent("156 kişilik");
  });
});

describe("#91 the room link is a 44 × 44 target on touch (MOBILE.md M-02)", () => {
  it("carries the coarse-pointer min width as well as the min height; the text stays left-aligned", async () => {
    const { ROOM_LINK_CLASS } = await import("./find-room-view");
    expect(ROOM_LINK_CLASS).toContain("pointer-coarse:min-h-11");
    expect(ROOM_LINK_CLASS).toContain("pointer-coarse:min-w-11");
    expect(ROOM_LINK_CLASS).not.toContain("justify-center");
  });
});

describe("motion audit T2 / T3: searching again and typing with results on screen", () => {
  const many = (n: number) => ok(Array.from({ length: n }, (_, i) => row(`A${200 + i}`, `A ${200 + i}`, 200 + i, 40, i % 3 ? "free" : "busy", i % 3 ? "book" : "none")));

  it("dims the old rooms while the next search runs, then shows the new ones undimmed", async () => {
    let answer: (v: unknown) => void = () => undefined;
    api.search.mockResolvedValueOnce(ok([row("A201", "A 201", 201, 40, "free")])).mockImplementationOnce(() => new Promise((res) => (answer = res)));
    const user = mount();
    await user.click(screen.getByTestId("fr-search"));
    expect(await screen.findByTestId("fr-room-A201")).toBeInTheDocument();
    expect(screen.getByTestId("fr-results-wrap")).not.toHaveAttribute("data-stale");
    await user.click(screen.getByTestId("fr-search"));
    await waitFor(() => expect(screen.getByTestId("fr-results-wrap")).toHaveAttribute("data-stale", "true"));
    expect(screen.getByTestId("fr-room-A201")).toBeInTheDocument();
    act(() => answer(ok([row("A202", "A 202", 202, 40, "free")])));
    expect(await screen.findByTestId("fr-room-A202")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("fr-results-wrap")).not.toHaveAttribute("data-stale"));
  });

  it("typing in the form does not render the rooms again, and the fit stays that of the search", async () => {
    api.search.mockResolvedValue(many(60));
    const user = mount();
    await user.type(screen.getByTestId("fr-headcount"), "30");
    await user.click(screen.getByTestId("fr-search"));
    await screen.findByTestId("fr-room-A201");
    const rows = vi.mocked(buildingLabel);
    rows.mockClear();
    const before = screen.getByTestId("fr-room-A201").textContent;
    await user.type(screen.getByTestId("fr-headcount"), "55");
    // the building chips of the form use the same label; the rows' labels do not run
    expect(rows.mock.calls.length).toBeLessThan(60);
    expect(screen.getByTestId("fr-room-A201").textContent).toBe(before);
  });

  it("renders the folded rooms only when they are opened", async () => {
    api.search.mockResolvedValue(many(6));
    const user = mount();
    await user.click(screen.getByTestId("fr-search"));
    await screen.findByTestId("fr-room-A201");
    expect(screen.queryByTestId("fr-room-A200")).toBeNull();
    const fold = screen.getByTestId<HTMLDetailsElement>("fr-others");
    fold.open = true;
    fireEvent(fold, new Event("toggle"));
    expect(await screen.findByTestId("fr-room-A200")).toBeInTheDocument();
  });
});

describe("L242 what holds a busy room", () => {
  const held = { ...row("A105", "A 105", 5, 60, "busy", "none"), busy_with: "Rezervasyon", busy_label: { tr: "Rezervasyon", en: "Booking" } };

  it.each([["tr", "Rezervasyon"], ["en", "Booking"]] as const)("names the holder in %s", async (locale, word) => {
    api.search.mockResolvedValue(ok([held]));
    const user = mount(locale);
    const date = screen.getByTestId("fr-date");
    fireEvent.change(date, { target: { value: locale === "tr" ? "04.02.2027" : "2027-02-04" } });
    fireEvent.blur(date);
    await user.click(screen.getByTestId("fr-search"));
    // rooms that cannot be booked are folded, and rendered once the fold is opened
    const fold = await screen.findByTestId<HTMLDetailsElement>("fr-others");
    fold.open = true;
    fireEvent(fold, new Event("toggle"));
    const card = await screen.findByTestId("fr-room-A105");
    expect(card).toHaveTextContent(word);
    if (locale === "en") expect(card).not.toHaveTextContent("Rezervasyon");
  });
});

describe("#197 / #204 the result card and the fold on a phone", () => {
  const search = async (rows: unknown[]) => {
    api.search.mockResolvedValue(ok(rows));
    const user = mount();
    await pickBaharDate();
    await user.click(screen.getByTestId("fr-search"));
  };

  it("#197: the 'Uymayan n derslik' line is a 44 px target on touch", async () => {
    await search([row("A105", "A 105", 5, 60, "free"), row("B207", "B 207", 7, 20, "too_small", "none")]);
    expect((await screen.findByTestId("fr-others")).querySelector("summary")).toHaveClass("pointer-coarse:min-h-11");
  });

  it("#204: a requestable room says it needs approval in one badge and one line; a partly free one keeps its sentence", async () => {
    const generic = { ...row("A105", "A 105", 5, 60, "requestable", "request"), reason: { tr: "Onay gerekli: talep oluşturulur", en: "Needs approval: a request is created" } };
    const byRule = { ...row("A106", "A 106", 6, 60, "requestable", "request"), reason: { tr: "En çok 14 gün önceden", en: "At most 14 days ahead" } };
    const partial = { ...row("A107", "A 107", 8, 60, "partial", "request"), reason: { tr: "1/2 tarih boş", en: "free on 1 of 2 dates" } };
    await search([generic, byRule, partial]);
    const card = await screen.findByTestId("fr-room-A105");
    expect(card.textContent!.match(/onay/gi)).toHaveLength(2);
    expect(card).toHaveTextContent("Onay gerekli: talep oluşturulur");
    expect(screen.getByTestId("fr-room-A106")).toHaveTextContent("En çok 14 gün önceden");
    expect(screen.getByTestId("fr-room-A106")).toHaveTextContent("Onay gerekir");
    expect(screen.getByTestId("fr-room-A107")).toHaveTextContent("Bu dersliği bir onaycı onaylar");
  });
});

describe("FL-R17-ACA-001 a date that cannot be read", () => {
  it("is named at the field; the rooms of the old date go and nothing is searched until it is right", async () => {
    api.url = "date=2027-02-04&headcount=40";
    api.search.mockReset();
    api.search.mockResolvedValue(ok([row("A105", "A 105", 5, 60, "free", "request")]));
    const user = mount();
    await user.click(await screen.findByTestId("fr-search"));
    expect(await screen.findByTestId("fr-room-A105")).toBeInTheDocument();
    const date = document.querySelector<HTMLInputElement>("#fr-date")!;
    await user.clear(date);
    await user.type(date, "45.13.2027");
    await user.tab();
    expect(screen.getByTestId("date-field-refused")).toHaveTextContent("Bu bir tarih değil.");
    expect(date).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByTestId("fr-room-A105")).toBeNull();
    await user.click(screen.getByTestId("fr-search"));
    expect(api.search).toHaveBeenCalledTimes(1);
    expect(date).toHaveFocus();
    await user.clear(date);
    await user.type(date, "05.02.2027");
    await user.click(screen.getByTestId("fr-search"));
    await waitFor(() => expect(api.search).toHaveBeenCalledTimes(2));
    expect(JSON.stringify(api.search.mock.calls[1])).toContain("2027-02-05");
  });

  it("an answer that is still on its way does not come back under the unreadable date", async () => {
    api.url = "date=2027-02-04&headcount=40";
    api.search.mockReset();
    let answer: (v: unknown) => void = () => undefined;
    api.search.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    const user = mount();
    await user.click(await screen.findByTestId("fr-search"));
    const date = document.querySelector<HTMLInputElement>("#fr-date")!;
    await user.clear(date);
    await user.type(date, "abc");
    await user.tab();
    await act(async () => answer(ok([row("A105", "A 105", 5, 60, "free", "request")])));
    expect(screen.queryByTestId("fr-room-A105")).toBeNull();
  });
});

describe("R20 NAI-002 a date in no open term", () => {
  it("clears the rooms of the previous search: they were for another date", async () => {
    api.url = "date=2027-02-04&headcount=40";
    api.search.mockReset();
    api.search.mockResolvedValueOnce(ok([row("A105", "A 105", 5, 60, "free", "request")]));
    const user = mount("en");
    await user.click(await screen.findByTestId("fr-search"));
    expect(await screen.findByTestId("fr-room-A105")).toBeInTheDocument();
    const { HttpError } = await import("@/lib/api/client");
    api.search.mockRejectedValueOnce(new HttpError(409, "x", { detail: { code: "calendar", message: "no open term covers 31/12/2026", message_tr: "31.12.2026 hiçbir açık dönemin içinde değil.", message_en: "31/12/2026 is not inside any open term." } }));
    await user.click(screen.getByTestId("fr-search"));
    expect(await screen.findByTestId("fr-date-error")).toHaveTextContent("No open term covers 31/12/2026");
    expect(screen.queryByTestId("fr-room-A105")).toBeNull();
  });
});
