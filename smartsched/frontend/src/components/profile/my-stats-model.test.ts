import { describe, expect, it } from "vitest";
import { translate, type MessageKey, type Vars } from "@/lib/i18n";
import type { BookingOut } from "@/lib/api/crbs";
import { loadRows, myTiles, otherTermCounts, quotaSentence, termWords, timetableDayHref } from "./my-stats-model";

const t = (k: MessageKey, v?: Vars) => translate("tr", k, v);

describe("CH-11 my statistics (tiles + quota)", () => {
  it("three tiles: active, this term, open requests", () => {
    const tiles = myTiles({ totals: { active: 3, session: 12, all: 40 } }, 2);
    expect(tiles).toEqual([
      { key: "active", value: 3, label: "charts.mine.active" },
      { key: "term", value: 12, label: "charts.mine.term" },
      { key: "open", value: 2, label: "charts.mine.open" },
    ]);
  });

  it("quota: used out of the limit (periods when the server counts them); nothing without a limit", () => {
    expect(quotaSentence({ totals: { active: 3, session: 0, all: 0 }, limits: { max_active_bookings: 5 } }, t)).toBe("3 / 5 aktif rezervasyon hakkı kullanıldı");
    expect(quotaSentence({ totals: { active: 2, active_periods: 4, session: 0, all: 0 }, limits: { max_active_bookings: 5 } }, t)).toBe("4 / 5 aktif rezervasyon hakkı kullanıldı");
    expect(quotaSentence({ totals: { active: 3, session: 0, all: 0 }, limits: { max_active_bookings: null } }, t)).toBeNull();
  });
});

describe("CH-11 weekly teaching load (academician)", () => {
  it("Monday to Friday always, the weekend only when it has classes; 0 reads 'ders yok'", () => {
    const rows = loadRows({ days: [{ day: 1, periods: 4, minutes: 200 }, { day: 3, periods: 6, minutes: 300 }, { day: 6, periods: 2, minutes: 100 }] }, "tr", t);
    expect(rows.map((r) => r.day)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(rows.map((r) => r.label)).toEqual(["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"]);
    expect(rows.map((r) => r.display)).toEqual(["4 ders saati", "ders yok", "6 ders saati", "ders yok", "ders yok", "2 ders saati"]);
  });

  it("each row links to that day of the timetable for the linked instructor", () => {
    expect(timetableDayHref(3, 41, 12)).toBe("/timetable?lens=day&day=3&subject=instructor%3A41&run=12");
    expect(timetableDayHref(1, 41, null)).toBe("/timetable?lens=day&day=1&subject=instructor%3A41");
  });
});

describe("FLT R2 #39: the tiles agree with the list", () => {
  it("upcoming (any creator) is the first number when the server sends it; active stays the fallback", () => {
    const tiles = myTiles({ totals: { active: 0, session: 0, all: 1, upcoming: 1 } }, 0);
    expect(tiles[0]).toMatchObject({ key: "active", value: 1, label: "charts.mine.upcoming" });
    expect(myTiles({ totals: { active: 3, session: 12, all: 40 } }, 2)[0]).toMatchObject({ key: "active", value: 3, label: "charts.mine.active" });
  });
  it("the term tile names the term it counts", () => {
    const tiles = myTiles({ totals: { active: 0, session: 0, all: 1, upcoming: 1, session_term: { id: 2, code: "2026-GUZ" } } }, 0, "Güz 2026-27");
    expect(tiles[1]).toMatchObject({ key: "term", value: 0, term: "Güz 2026-27" });
    expect(myTiles({ totals: { active: 0, session: 0, all: 0, session_term: null } }, 0)[1]!.term).toBeUndefined();
    // #53: the part of "upcoming" someone else made in the person's name rides on the first tile; 0 or absent: nothing
    expect(myTiles({ totals: { active: 0, session: 0, all: 3, upcoming: 3, upcoming_on_behalf: 2 } }, 0)[0]!.onBehalf).toBe(2);
    expect(myTiles({ totals: { active: 0, session: 0, all: 3, upcoming: 3, upcoming_on_behalf: 0 } }, 0)[0]!.onBehalf).toBeUndefined();
    expect(myTiles({ totals: { active: 1, session: 0, all: 3 } }, 0)[0]!.onBehalf).toBeUndefined();
  });
});

describe("#147: terms in words", () => {
  it("the stored name wins; a name that is only the code is built from its season and year; never the code", () => {
    expect(termWords({ code: "2026-GUZ", name: "Güz 2026-27" }, "tr", t)).toBe("Güz 2026-27");
    expect(termWords({ code: "2026-GUZ", name: "2026-GUZ" }, "tr", t)).toBe("Güz 2026-27");
    expect(termWords({ code: "2027-BAHAR" }, "tr", t)).toBe("Bahar 2027");
    expect(termWords({ code: "2026-GUZ" }, "en", (k, v) => translate("en", k, v))).toBe("Fall 2026-27");
    expect(termWords({ code: "X1" }, "tr", t)).toBeNull();
  });

  it("counts the upcoming bookings of the other terms, one submission once, past and unnamed terms left out", () => {
    const b = (id: number, term_id: number, date: string, extra: Partial<BookingOut> = {}) => ({ id, term_id, date, type: "single", status: "BOOKED", room_id: 1, start_period: id, end_period: id, ...extra }) as BookingOut;
    const sessions = [{ id: 2, code: "2026-GUZ", name: "Güz 2026-27" }, { id: 4, code: "2027-BAHAR", name: "Bahar 2027" }];
    const rows = [b(1, 4, "2027-02-04", { group_id: 9 }), b(2, 4, "2027-02-04", { group_id: 9 }), b(3, 4, "2027-02-11"), b(4, 2, "2026-12-28"), b(5, 4, "2026-12-01"), b(6, 8, "2027-07-01")];
    expect(otherTermCounts(rows, "2026-12-24", 2, sessions, "tr", t)).toEqual([{ id: 4, name: "Bahar 2027", count: 2 }]);
    expect(otherTermCounts(rows, "2026-12-24", null, sessions, "tr", t).map((x) => x.name)).toEqual(["Güz 2026-27", "Bahar 2027"]);
  });
});
