/** Flow-loop round 1, free-slot list: #11 (hidden restricted rooms are named), #18 (started periods say so), #24 (room search). */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Grid, GridSlot } from "@/lib/api/crbs";
import { I18nProvider } from "@/lib/i18n/provider";
import { dateFormatter } from "./date-format";
import { FreeSlotsList } from "./free-slots-list";
import { blockedHours, type FreeRoom } from "./reserve-model";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), usePathname: () => "/bookings", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

const D = "2027-02-04";
const periods = [1, 2, 3].map((n) => ({ id: n, name: `P${n}`, time_start: `0${7 + n}:30`, time_end: `0${8 + n}:10`, start_period: n, end_period: n, days: [1, 2, 3, 4, 5] }));
const grid: Grid = {
  display: "day",
  term: { id: 4, code: "2027-BAHAR", name: "Bahar 2027", start: "2027-02-01", end: "2027-06-11" },
  date: D,
  dates: [{ date: D, weekday: 4, open: true }],
  periods,
  rooms: [
    { id: 1, name: "A 101", code: "A101" },
    { id: 2, name: "C 606", code: "C606" },
  ],
  slots: [],
  nav: {},
  limits: {},
  problems: [],
};
const slot = (room_id: number, p: number, extra: Partial<GridSlot> = {}): GridSlot => ({ date: D, period_id: p, room_id, status: "available", allow_single: true, ...extra });
const rooms: FreeRoom[] = [
  { room: grid.rooms[0]!, grid, count: 2, days: [{ date: D, runs: [[slot(1, 1, { past: true }), slot(1, 2)]] }] },
  { room: grid.rooms[1]!, grid, count: 1, days: [{ date: D, runs: [[slot(2, 3)]] }] },
];

function renderList(props: Partial<Parameters<typeof FreeSlotsList>[0]> = {}) {
  render(
    <I18nProvider initialLocale="tr">
      <FreeSlotsList rooms={rooms} loading={false} week={false} fmt={dateFormatter(null, "tr")} deptFirst={false} onReserve={() => undefined} onRoomInfo={() => undefined} {...props} />
    </I18nProvider>,
  );
}

describe("free-slot list · flow-loop round 1", () => {
  it("#11: the rooms the viewer may not book are named with the reason instead of vanishing", () => {
    renderList({ restricted: [{ name: "A 201" }, { name: "A 202" }, { name: "A 203" }] });
    expect(screen.getByTestId("free-slots-restricted")).toHaveTextContent("3 derslik size kapalı (A 201, A 202, A 203): bu derslikleri rezerve etme izniniz yok.");
  });

  const rule = (over: object = {}) => ({ date: D, rule: "quiet_hours", tr: "Perşembe 09:30-23:00 arası rezervasyon yapılmaz", en: "No bookings on Thursday 09:30-23:00", period_ids: [2, 3], room_ids: [1, 2], everywhere: true, ...over });

  it("#277: the hours a rule closes are named with the rule instead of vanishing", () => {
    renderList({ rules: blockedHours([{ ...grid, rules: [rule()] }], "tr") });
    expect(screen.getByTestId("free-slots-rules")).toHaveTextContent("P2–P3 kapalı: Perşembe 09:30-23:00 arası rezervasyon yapılmaz");
  });

  it("#277: with nothing free the reason stands beside the empty list; a rule for some rooms says so", () => {
    renderList({ rooms: [], rules: blockedHours([{ ...grid, rules: [rule({ everywhere: false, period_ids: [1] })] }], "tr") });
    expect(screen.getByText("Bu gün rezerve edebileceğiniz boş ders saati yok.")).toBeInTheDocument();
    expect(screen.getByTestId("free-slots-rules")).toHaveTextContent("P1 bazı dersliklerde kapalı:");
  });

  it("#277: a week says each rule once and leaves the closed days to their own line", () => {
    const shut = { reason: "blackout", tr: "Kapalı", en: "Closed" };
    const week = [{ ...grid, rules: [rule()] }, { ...grid, rules: [rule({ period_ids: [1, 2] })] }, { ...grid, dates: [{ ...grid.dates[0]!, closed: shut }], rules: [rule({ tr: "Bakım" })] }];
    expect(blockedHours(week, "tr")).toEqual([{ text: rule().tr, periods: ["P2", "P3", "P1"], everywhere: true, days: [D], hours: null }]);
  });

  it("#277: the same hours on several days of a week are one line", () => {
    const hours = { start: "09:30", end: "23:00" };
    const fri = "2027-02-05";
    const week = [{ ...grid, rules: [rule({ hours })] }, { ...grid, date: fri, dates: [{ date: fri, weekday: 5, open: true }], rules: [rule({ hours, date: fri, tr: "Cuma" })] }];
    renderList({ week: true, rules: blockedHours(week, "tr") });
    expect(screen.getByTestId("free-slots-rules").textContent).toBe("Per, Cum · P2–P3 kapalı: 09:30-23:00 arası rezervasyon yapılmaz");
  });

  it("#18: a started period the viewer may still record is listed with the note, like the grid cell", () => {
    renderList();
    const started = screen.getAllByTestId("free-slot").find((b) => b.dataset.slotKey === `${D}|1|1`)!;
    expect(started.getAttribute("aria-label")).toMatch(/başladı · yönetici olarak yine de kaydedebilirsiniz/);
    expect(started).toHaveTextContent("başladı");
    const later = screen.getAllByTestId("free-slot").find((b) => b.dataset.slotKey === `${D}|2|1`)!;
    expect(later.getAttribute("aria-label")).not.toMatch(/başladı/);
  });

  it("#24: typing 606 leaves only C 606; an unmatched query says so", () => {
    const { unmount } = render(
      <I18nProvider initialLocale="tr">
        <FreeSlotsList rooms={rooms} loading={false} week={false} fmt={dateFormatter(null, "tr")} deptFirst={false} onReserve={() => undefined} onRoomInfo={() => undefined} filter="606" />
      </I18nProvider>,
    );
    expect(screen.queryByTestId("free-room-A101")).toBeNull();
    expect(screen.getByTestId("free-room-C606")).toBeInTheDocument();
    unmount();
    renderList({ filter: "Z 9" });
    expect(screen.getByTestId("free-slots-no-match")).toHaveTextContent("“Z 9” ile eşleşen derslik yok.");
  });
});
