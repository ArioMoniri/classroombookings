import { describe, expect, it } from "vitest";
import type { ClassRow } from "@/lib/api/studio-schemas";
import { translate } from "@/lib/i18n";
import { classesCsv } from "./classes-csv";

const base = { course_code: "PHAR 240", course_name: "=Kozmetoloji; giriş", section_label: "1", program_name: "Eczacılık", faculty_name: "Eczacılık", class_year: 2, day: 1, days: [1], start_period: 1, end_period: 2, weeks: [1, 2, 3], enrolment: 60, mode: "F2F", requested_room_codes: [], requested_building: "A", requested_tags: ["SOFTWARE:JASP", "LAB"], definitive_room_codes: [] };
const opts = (kind: "COURSE" | "EXAM", locale: "tr" | "en") => ({ kind, needs: [{ tag: "SOFTWARE:JASP", label: "Yazılım: JASP", rooms: 1 }], isLeftOut: (id: number) => id === 2, locale, t: ((k: never, v: never) => translate(locale, k, v)) as never });
const lines = (rows: object[], kind: "COURSE" | "EXAM", locale: "tr" | "en" = "tr") => classesCsv(rows as ClassRow[], opts(kind, locale)).replace("\uFEFF", "").split("\r\n");

describe("the selected classes as a CSV", () => {
  it("courses: named needs, Turkish separator, no formula", () => {
    const [head, one, two] = lines([{ ...base, id: 1 }, { ...base, id: 2 }], "COURSE");
    expect(head).toBe("Ders;Ders adı;Şube;Program;Fakülte;Sınıf;Gün;Başlangıç;Bitiş;Haftalar;Öğrenci;Eğitim şekli;Tercih edilen derslikler;Derslikte bulunmalı;Plana dahil");
    expect(one.startsWith(`PHAR 240;"'=Kozmetoloji; giriş";1;`)).toBe(true);
    expect(one).toContain("Yazılım: JASP, LAB;Evet");
    expect(two.endsWith(";Hayır")).toBe(true);
  });
  it("exams: date, rooms needed and the venue request instead of weeks and mode", () => {
    const [head, row] = lines([{ ...base, id: 1, date: "2026-06-02", requested_room_count: 3, requested_venue_text: "A 101 / A 106" }], "EXAM", "en");
    expect(head).toContain("Date");
    expect(head).toContain("Rooms needed,Preferred rooms,Venue request");
    expect(head).not.toContain("Weeks");
    expect(row).toContain("2026-06-02");
    expect(row).toContain("60,3,A block,A 101 / A 106,Yes");
  });
});
