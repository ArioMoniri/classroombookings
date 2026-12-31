/**
 * #152: /reserve near the end of a term. `GET /bookings/grid` answers 409 `calendar` for a day outside the term, as the
 * backend does; the fetch stub keeps that rule, so a page that asks for the Monday after the term's last Saturday sees
 * the same refusal as on the real stack.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDay } from "./quick-reserve-model";
import { I18nProvider } from "@/lib/i18n/provider";
import type { Locale } from "@/lib/i18n";

const url = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(url.search), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/reserve" }));
vi.mock("@/lib/use-hydrated", () => ({ useHydrated: () => true }));
vi.mock("./today-strip", () => ({ TodayStrip: () => null }));
vi.mock("@/components/bookings/use-booking-format", async (orig) => ({ ...(await orig<typeof import("@/components/bookings/use-booking-format")>()), useProfileLanguage: () => undefined }));

import { QuickReserveView } from "./quick-reserve-view";

const GUZ = { id: 2, code: "2026-GUZ", name: "Güz 2026-27", start: "2026-09-21", end: "2026-12-27", is_current: true, is_selectable: true };
const BAHAR = { id: 4, code: "2027-BAHAR", name: "Bahar 2027", start: "2027-02-01", end: "2027-05-14", is_current: false, is_selectable: true };
const periods = [3, 4, 5].map((n) => ({ id: n, name: `P${n}`, time_start: `${7 + n}:10`, time_end: `${7 + n}:55`, start_period: n, end_period: n, days: [1, 2, 3, 4, 5] }));
const weekday = (iso: string) => ((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

let today = "2026-12-26";
let sessions = [BAHAR, GUZ];
let current = 2;
let gridDown = false;
/** what `/bookings/dates` adds to a day: a holiday, a blackout */
let shut: Record<string, object> = {};
let gridDays: string[] = [];
/** periods the published history marks as a peak on Wednesdays (AS-17) */
let peakAt: number[] = [];

function answer(u: URL): [number, unknown] {
  const q = u.searchParams;
  const path = u.pathname;
  const term = sessions.find((s) => s.id === Number(q.get("term_id")));
  if (path.endsWith("/bookings/context")) return [200, { sessions, current_term_id: current, room_groups: [], display: { type: "day", columns: "periods", use_room_groups: false }, date_patterns: {}, permissions: ["book_single.create"], limits: {}, active_bookings: 0 }];
  if (path.endsWith("/bookings/dates")) {
    if (!term) return [409, { detail: { code: "calendar", message: "no term" } }];
    const dates = [];
    for (let d = term.start; d <= term.end; d = addDay(d, 1)) dates.push({ date: d, weekday: weekday(d), open: true, ...shut[d] });
    return [200, { term_id: term.id, today, weeks: [], dates }];
  }
  if (path.endsWith("/bookings/grid")) {
    const d = q.get("date")!;
    gridDays.push(d);
    if (gridDown) return [500, { detail: "down" }];
    if (!term || d < term.start || d > term.end) return [409, { detail: { code: "calendar", message: `${d} is outside term`, message_tr: `${d} dönemin dışında.`, message_en: `${d} is outside the term.` } }];
    const shown = weekday(d) > 5 ? [] : periods;
    return [200, { display: "day", term, date: d, dates: [{ date: d, weekday: weekday(d), open: true }], periods: shown, rooms: [{ id: 1, name: "A 101", code: "A101" }], slots: shown.map((p) => ({ date: d, period_id: p.id, room_id: 1, status: "available", allow_single: true })), nav: {}, limits: {}, problems: [] }];
  }
  if (path.endsWith("/analytics/peaks/campus")) {
    const cells = [3, 4, 5].map((n) => ({ day: 3, period: n, group: "*", value: peakAt.includes(n) ? 92 : 50, lo80: 40, hi80: 97, n_weeks: 12, rooms: 80, peak: peakAt.includes(n), label: { tr: "x", en: "x" } }));
    return [200, { term_id: 2, term_code: "B", period_kind: "LECTURE", group_by: "campus", threshold_pct: 85, weeks: [], rooms: 80, cells, peaks: [], period_profile: [], method: "shrunk_weekly_mean", confidence: "medium" }];
  }
  if (path.endsWith("/auth/me")) return [200, { id: 1, email: "a@example.test", display_name: "A.", roles: [], permissions: ["book_single.create"] }];
  if (path.endsWith("/rooms/find")) return [200, { term_id: term?.id ?? 2, slots: [], closed_dates: [], results: [], alternatives: [] }];
  return [200, []];
}

function mount(locale: Locale = "tr") {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale={locale}>
        <QuickReserveView />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
const days = () => within(screen.getByTestId("qr-days")).getAllByRole("radio").map((el) => el.getAttribute("data-testid"));

beforeEach(() => {
  today = "2026-12-26";
  sessions = [BAHAR, GUZ];
  current = 2;
  gridDown = false;
  shut = {};
  gridDays = [];
  peakAt = [];
  url.search = "";
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const [status, body] = answer(new URL(String(u), "http://localhost"));
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("#152 the last weekend of a term (today is Saturday, the term ends on Sunday)", () => {
  it("says why there is nothing to choose, links to the last week and never asks for a day outside the term", async () => {
    mount();
    const note = await screen.findByTestId("qr-term-over");
    expect(note).toHaveTextContent("Güz 2026-27 döneminde rezerve edilebilecek gün kalmadı");
    expect(note).toHaveTextContent("Dönemin son günü: 27 Aralık");
    expect(screen.getByTestId("qr-last-week")).toHaveAttribute("href", "/bookings?display=room&date=2026-12-25&term=2");
    expect(screen.queryByTestId("qr-days-loading")).toBeNull();
    expect(gridDays.filter((d) => d > GUZ.end)).toEqual([]);
  });

  it("goes on to the next term and back", async () => {
    const user = mount("en");
    await user.click(await screen.findByRole("button", { name: "Go to Bahar 2027" }));
    await waitFor(() => expect(days()[0]).toBe("qr-day-2027-02-01"));
    expect(days()).toHaveLength(7);
    // a day of another month names its month
    expect(screen.getByTestId("qr-day-2027-02-01")).toHaveTextContent("1 Feb");
    expect(await screen.findByTestId("qr-slots")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to Güz 2026-27" }));
    expect(await screen.findByTestId("qr-term-over")).toBeInTheDocument();
  });

  it("offers no next term when there is none", async () => {
    sessions = [GUZ];
    mount();
    await screen.findByTestId("qr-term-over");
    expect(screen.queryByTestId("qr-next-term")).toBeNull();
  });
});

describe("#152 the last school days of a term", () => {
  it("lists the days that are left and says that later days cannot be booked", async () => {
    today = "2026-12-24";
    mount();
    expect(await screen.findByTestId("qr-term-ending")).toHaveTextContent("Güz 2026-27 döneminin son günü 27 Aralık; sonraki günler rezerve edilemez.");
    expect(days()).toEqual(["qr-day-2026-12-24", "qr-day-2026-12-25"]);
    expect(screen.getByTestId("qr-next-term")).toHaveTextContent("Bahar 2027 dönemine geç");
  });

  it("says nothing in the middle of a term", async () => {
    today = "2026-10-05";
    mount();
    await screen.findByTestId("qr-days");
    expect(days()).toHaveLength(7);
    expect(screen.queryByTestId("qr-term-ending")).toBeNull();
    expect(screen.queryByTestId("qr-term-over")).toBeNull();
  });

  it("a linked day outside every term shows the refusal and a way back to the last day that can be booked", async () => {
    today = "2026-12-24";
    url.search = "date=2026-12-28";
    const user = mount();
    const refused = await screen.findByTestId("qr-day-refused");
    expect(refused).toHaveTextContent("2026-12-28 dönemin dışında.");
    await user.click(await within(refused).findByRole("button", { name: "25 Aralık gününe dön" }));
    await waitFor(() => expect(screen.getByTestId("qr-day-2026-12-25")).toHaveAttribute("aria-checked", "true"));
    expect(screen.queryByTestId("qr-day-refused")).toBeNull();
  });

  it("#199: a linked day before the term offers its first bookable day, one after it the last", async () => {
    today = "2026-12-30";
    sessions = [BAHAR];
    current = 4;
    url.search = "date=2026-12-30";
    const user = mount();
    const refused = await screen.findByTestId("qr-day-refused");
    expect(within(refused).queryByRole("button", { name: /14 Mayıs/ })).toBeNull();
    await user.click(await within(refused).findByRole("button", { name: "1 Şubat gününe git" }));
    await waitFor(() => expect(screen.getByTestId("qr-day-2027-02-01")).toHaveAttribute("aria-checked", "true"));
    expect(screen.queryByTestId("qr-day-refused")).toBeNull();
  });

  it("#199: a day after that term offers the last one", async () => {
    today = "2026-12-30";
    sessions = [BAHAR];
    current = 4;
    url.search = "date=2027-06-20";
    mount("en");
    expect(await within(await screen.findByTestId("qr-day-refused")).findByRole("button", { name: "Back to 14 May" })).toBeInTheDocument();
  });

  it("a linked day of the next term opens in that term", async () => {
    url.search = "date=2027-02-04";
    mount();
    await waitFor(() => expect(screen.getByTestId("qr-day-2027-02-04")).toHaveAttribute("aria-checked", "true"));
    expect(await screen.findByTestId("qr-slots")).toBeInTheDocument();
  });
});

describe("#152 between two terms and on a failure", () => {
  it("the break between two terms opens on the first days of the next one", async () => {
    today = "2027-01-05";
    current = 4;
    mount();
    await waitFor(() => expect(days()[0]).toBe("qr-day-2027-02-01"));
    expect(gridDays.every((d) => d >= BAHAR.start)).toBe(true);
  });

  it("a failed request ends the skeleton with a message and a retry", async () => {
    today = "2026-10-05";
    gridDown = true;
    const user = mount();
    const failed = await screen.findByTestId("qr-days-failed");
    gridDown = false;
    await user.click(within(failed).getByRole("button", { name: "Tekrar dene" }));
    expect(await screen.findByTestId("qr-days")).toBeInTheDocument();
  });
});

describe("AS-17 the peak hint in step 1", () => {
  it("marks a peak hour, names a calmer one and leaves the choice alone", async () => {
    today = "2026-10-21"; // a Wednesday
    peakAt = [3];
    const user = mount("en");
    const chip = await screen.findByTestId("fr-peak");
    expect(chip).toHaveTextContent("Peak hour");
    expect(chip).toHaveTextContent("92%");
    expect(within(chip).getByTestId("fr-peak-alt")).toHaveTextContent("period 4");
    const chosen = () => within(screen.getByTestId("qr-slots")).getByRole("radio", { checked: true });
    expect(chosen()).toHaveAccessibleName(/P3|3/);
    await user.click(within(screen.getByTestId("qr-slots")).getAllByRole("radio")[1]!);
    await waitFor(() => expect(screen.queryByTestId("fr-peak")).toBeNull());
  });
});

describe("#276 a closed day reached by its address", () => {
  beforeEach(() => {
    today = "2027-02-10";
    current = 4;
  });
  const go = async (day: string) => {
    const next = await screen.findByTestId("grid-closed-day-next");
    expect(next).toHaveTextContent(day);
    await userEvent.setup().click(next);
    await waitFor(() => expect(gridDays.at(-1)).toBe("2027-03-01"));
    expect(screen.queryByTestId("grid-closed-day")).toBeNull();
  };

  it.each([
    ["a blackout", { open: false, reason: "blackout", closed: { reason: "blackout", tr: "Kapalı: Bakım", en: "Closed: Maintenance", name: "Bakım" } }, "Kapalı: Bakım"],
    ["a holiday", { open: false, reason: "holiday", holiday: "Deneme" }, "Tatil: Deneme"],
  ])("%s: the day, the reason and the next open day", async (_, info, reason) => {
    shut = { "2027-02-26": info };
    url.search = "date=2027-02-26";
    mount();
    const notice = await screen.findByTestId("grid-closed-day");
    expect(notice).toHaveTextContent("26 Şubat");
    expect(notice).toHaveTextContent(reason);
    expect(screen.queryByTestId("qr-slots")).toBeNull();
    await go("1 Mart");
  });

  it("a day that is over says so", async () => {
    url.search = "date=2027-02-03";
    mount();
    const notice = await screen.findByTestId("grid-closed-day");
    expect(notice).toHaveTextContent("Bu gün geçti; artık rezervasyon yapılamaz.");
  });

  it("FL-R17-ACA-001: unreadable text in the date field leaves no day to book on", async () => {
    url.search = "date=2027-02-11";
    const user = mount();
    expect(await screen.findByTestId("qr-slots")).toBeInTheDocument();
    await user.click(screen.getByTestId("qr-date-open"));
    const field = screen.getByTestId<HTMLInputElement>("qr-date");
    await user.clear(field);
    await user.type(field, "99.99.2027");
    await user.tab();
    expect(await screen.findByTestId("date-field-refused")).toHaveTextContent("Bu bir tarih değil.");
    expect(within(screen.queryByTestId("qr-slots") ?? document.createElement("div")).queryAllByRole("radio")).toHaveLength(0);
    expect(screen.getByText("Önce bir gün seçin.")).toBeInTheDocument();
  });
});

it("#322: the date field is announced with the label people see", async () => {
  today = "2026-10-21";
  const user = mount();
  await screen.findByTestId("qr-days");
  await user.click(await screen.findByTestId("qr-date-open"));
  expect(await screen.findByTestId("qr-date")).toHaveAccessibleName("Başka bir tarih");
});

describe("R18 NAI-003 the choice survives Back", () => {
  it("the day and the slot go into the address and are chosen again when the page opens from it", async () => {
    today = "2026-10-05";
    window.history.replaceState(null, "", "/reserve?keep=1");
    const user = mount();
    await user.click(await screen.findByTestId("qr-day-2026-10-07"));
    await user.click(await screen.findByTestId("qr-slot-p5"));
    const q = new URLSearchParams(window.location.search);
    expect([q.get("date"), q.get("slot"), q.get("keep")]).toEqual(["2026-10-07", "p5", "1"]);
    cleanup();
    url.search = window.location.search.slice(1);
    mount();
    expect(await screen.findByTestId("qr-day-2026-10-07")).toBeChecked();
    await waitFor(() => expect(screen.getByTestId("qr-slot-p5")).toBeChecked());
    window.history.replaceState(null, "", "/");
  });
});

describe("R20 NAI-008 the day chips", () => {
  it.each([["en", "Mon", "1 Feb"], ["tr", "Pzt", "1 Şub"]] as const)("%s: a day of another month has its number once", async (locale, word, date) => {
    today = "2026-12-31";
    sessions = [{ ...BAHAR, is_current: true }];
    current = 4;
    mount(locale);
    const chip = await screen.findByTestId("qr-day-2027-02-01");
    expect(chip.textContent).toBe(`${word}${date}`);
  });

  it("a day of this month keeps its number in the one line it has", async () => {
    today = "2027-02-01";
    sessions = [{ ...BAHAR, is_current: true }];
    current = 4;
    mount("en");
    expect((await screen.findByTestId("qr-day-2027-02-04")).textContent).toBe("Thu 4");
  });
});
