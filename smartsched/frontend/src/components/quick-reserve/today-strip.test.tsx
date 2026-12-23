/**
 * Lane IA-D (ia-simplify-2026-12.md §4.4, §5): the "Bugün" strip on /reserve. An empty day reads one calm line,
 * classes and live bookings are rows with a time chip and a room, the next free slot prefills step 1 in one tap,
 * more than three rows collapse to a sentence with a link to Derslerim, an unlinked staff account with nothing
 * booked sees no strip. Density: 44 px rows and action (M-02), no icons, no entrance motion.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { translate } from "@/lib/i18n";
import type { TodayBooking } from "./quick-reserve-model";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/reserve", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

const TODAY = "2026-12-23";
const week = (linked: boolean, classes: { start: string; end: string; codes?: string[]; rooms?: string[]; date?: string }[]) => ({
  week_start: "2026-12-21",
  week_end: "2026-12-27",
  prev: "2026-12-14",
  next: "2026-12-28",
  today: TODAY,
  linked,
  term_id: linked ? 2 : null,
  classes: classes.map((c, i) => ({ uid: `u${i}`, date: c.date ?? TODAY, start: c.start, end: c.end, codes: c.codes ?? ["PSY 278"], section: null, title: null, rooms: c.rooms ?? ["A-204"], week: 12 })),
});
const booking = (id: number, status: string, start: string, end: string): TodayBooking => ({ id, date: TODAY, status, time_start: start, time_end: end, period_name: null, room_name: "B-101" });
const opt = (time: string, full = false) => ({ key: `b${time}`, periodId: 1, time, full });

async function mountStrip(payload: unknown, props: Partial<Parameters<typeof import("./today-strip").TodayStrip>[0]> = {}) {
  const client = await import("@/lib/api/client");
  const spy = vi.spyOn(client, "request").mockImplementation(async (p: string) => {
    if (p === "/me/classes/week") return payload as never;
    throw new Error(p);
  });
  const { TodayStrip } = await import("./today-strip");
  const onPick = vi.fn();
  const view = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <TodayStrip today={TODAY} bookings={[]} options={[]} slotName={(o) => o.time} formatTime={(x) => x} onPick={onPick} {...props} />
      </I18nProvider>
    </QueryClientProvider>,
  );
  return { spy, onPick, view };
}

describe("TodayStrip", () => {
  it("a linked account with nothing today reads one calm line and still gets the next free slot", async () => {
    const { spy, onPick } = await mountStrip(week(true, []), { options: [opt("09:00")] });
    expect(await screen.findByTestId("today-strip-none")).toHaveTextContent("Bugün dersiniz veya rezervasyonunuz yok");
    expect(screen.queryAllByTestId("today-row")).toHaveLength(0);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(/^Bugün · /);
    fireEvent.click(screen.getByTestId("today-strip-next"));
    expect(onPick).toHaveBeenCalledWith(opt("09:00"));
    spy.mockRestore();
  });

  it("classes and live bookings are rows with time, what and room; a pending booking says Talep", async () => {
    const { spy } = await mountStrip(week(true, [{ start: "09:00", end: "09:50" }, { start: "13:00", end: "13:50", codes: ["PSI 213"], rooms: [] }]), { bookings: [booking(1, "PENDING", "10:00", "10:50"), booking(2, "CANCELLED", "11:00", "11:50")] });
    // the booking row shows at once (it is already in memory); the class rows join when /me/classes/week answers
    await vi.waitFor(() => expect(screen.getAllByTestId("today-row")).toHaveLength(3));
    const rows = screen.getAllByTestId("today-row");
    expect(rows[0]).toHaveTextContent("09:00–09:50PSY 278A-204");
    expect(rows[1]).toHaveTextContent("10:00–10:50TalepB-101");
    expect(rows[2]).toHaveTextContent("13:00–13:50PSI 213Derslik yok");
    // M-02: 44 px rows on every pointer (the strip is a touch surface on the phone home)
    for (const r of rows) expect(r).toHaveClass("min-h-11");
    expect(screen.getByTestId("today-strip").querySelector("svg")).toBeNull();
    spy.mockRestore();
  });

  it("the next free slot skips my own class and booking and prefills step 1 on tap (44 px target, named with the slot)", async () => {
    const { spy, onPick } = await mountStrip(week(true, [{ start: "09:00", end: "09:50" }]), { bookings: [booking(1, "BOOKED", "10:00", "10:50")], options: [opt("09:00"), opt("10:00"), opt("11:00", true), opt("12:00")], slotName: (o) => `${o.time} saati` });
    const next = await screen.findByTestId("today-strip-next");
    expect(next).toHaveClass("min-h-11");
    expect(next).toHaveAccessibleName("12:00 saati için rezerve et");
    fireEvent.click(next);
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick.mock.calls[0]![0]).toMatchObject({ key: "b12:00", time: "12:00" });
    spy.mockRestore();
  });

  it("no free slot left today: a quiet footnote, no button", async () => {
    const { spy } = await mountStrip(week(true, [{ start: "09:00", end: "09:50" }]), { options: [opt("09:00"), opt("10:00", true)] });
    expect(await screen.findByTestId("today-strip-full")).toHaveTextContent("Bugün için boş saat kalmadı");
    expect(screen.queryByTestId("today-strip-next")).toBeNull();
    spy.mockRestore();
  });

  it("more than three rows collapse to one sentence with a link to Derslerim", async () => {
    const { spy } = await mountStrip(week(true, [{ start: "09:00", end: "09:50" }, { start: "10:00", end: "10:50" }, { start: "11:00", end: "11:50" }, { start: "13:00", end: "13:50" }]));
    expect(await screen.findByTestId("today-strip-more")).toHaveTextContent("Bugün 4 ders, ilki 09:00");
    expect(screen.queryAllByTestId("today-row")).toHaveLength(0);
    expect(screen.getByTestId("today-strip-classes")).toHaveAttribute("href", "/my-classes");
    spy.mockRestore();
  });

  it("an unlinked staff account with nothing booked today sees no strip; with a booking it sees the booking row", async () => {
    const a = await mountStrip(week(false, []));
    await vi.waitFor(() => expect(screen.queryByTestId("today-strip-loading")).toBeNull());
    expect(screen.queryByTestId("today-strip")).toBeNull();
    a.view.unmount();
    a.spy.mockRestore();
    const b = await mountStrip(week(false, []), { bookings: [booking(1, "BOOKED", "10:00", "10:50")] });
    expect(await screen.findAllByTestId("today-row")).toHaveLength(1);
    b.spy.mockRestore();
  });

  it("TR and EN carry every key; sentence case, no exclamation marks", () => {
    const keys = ["quickReserve.today.title", "quickReserve.today.none", "quickReserve.today.empty", "quickReserve.today.more", "quickReserve.today.next", "quickReserve.today.reserve", "quickReserve.today.reserveAt", "quickReserve.today.booking", "quickReserve.today.request", "quickReserve.today.noRoom", "quickReserve.today.rows", "myClasses.openReserve", "myClasses.openReserveDay", "moderation.mine.emptyReserve"] as const;
    for (const k of keys) {
      for (const lang of ["tr", "en"] as const) {
        const s = translate(lang, k, { date: "x", n: 2, first: "09:00", slot: "s", day: "d" });
        expect(s, `${lang} ${k}`).not.toBe(k);
        expect(s, `${lang} ${k}`).not.toMatch(/!/);
      }
    }
    expect(translate("en", "quickReserve.today.more", { n: 3, first: "09:00" })).toBe("3 classes today, the first at 09:00");
  });

  it("no entrance motion: the strip imports no motion library and carries no animate class", () => {
    const src = readFileSync(path.resolve(import.meta.dirname, "today-strip.tsx"), "utf8");
    expect(src).not.toMatch(/from "motion/);
    expect(src).not.toMatch(/animate-(?!spin)/);
    expect(src).not.toMatch(/lucide-react/);
  });
});

describe("quick reserve density (ia-simplify §4.4)", () => {
  const view = readFileSync(path.resolve(import.meta.dirname, "quick-reserve-view.tsx"), "utf8");
  it("the strip sits above step 1 and prefills the slot on tap", () => {
    expect(view.indexOf("<TodayStrip")).toBeGreaterThan(0);
    expect(view.indexOf("<TodayStrip")).toBeLessThan(view.indexOf('id="qr-when"'));
    expect(view).toMatch(/onPick=\{[\s\S]*?setPickedDay\(today\)[\s\S]*?setPickedSlot\(o\.key\)/);
  });
  it("Tümünü göster keeps the first five rooms; the feature chip row scrolls inside its own scroller", () => {
    expect(view).toContain("const SHOW_FIRST = 5;");
    expect(view).toMatch(/data-testid="qr-features"[^>]*>|overscroll-x-contain[^>]*data-testid="qr-features"/);
    const features = view.slice(view.indexOf('aria-label={t("quickReserve.features.label")}'), view.indexOf('data-testid="qr-features"'));
    expect(features).toContain("overflow-x-auto");
    expect(features).toContain("overscroll-x-contain");
  });
  it("slot and day chips are 36 px on desktop and 44 px on touch", () => {
    const chip = readFileSync(path.resolve(import.meta.dirname, "chip-radio-group.tsx"), "utf8");
    expect(chip).toContain("min-h-9");
    expect(chip).toContain("pointer-coarse:min-h-11");
  });
});
