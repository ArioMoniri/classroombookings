/** The selected rows of the studio's class list as a CSV: what the list shows, with the course and exam columns. */
import { csvFilename, downloadText, toCsv, type ChartColumn } from "@/components/charts/chart-csv";
import type { ClassRow } from "@/lib/api/studio-schemas";
import type { RoomNeed } from "@/lib/api/wave1";
import type { Locale, MessageKey } from "@/lib/i18n";
import { PERIODS, dayName } from "@/lib/time";
import { weeksLabel } from "./bulk-change";

type T = (key: MessageKey, vars?: Record<string, string | number>) => string;
interface Options {
  kind: "COURSE" | "EXAM";
  needs: readonly RoomNeed[];
  isLeftOut: (id: number) => boolean;
  locale: Locale;
  t: T;
}

export function classesCsv(rows: readonly ClassRow[], { kind, needs, isLeftOut, locale, t }: Options): string {
  const label = new Map(needs.map((x) => [x.tag, x.label]));
  const flat = rows.map((r) => ({
    course: r.course_code ?? "",
    name: r.course_name ?? "",
    section: r.section_label ?? "",
    program: r.program_name ?? "",
    faculty: r.faculty_name ?? "",
    year: r.class_year,
    date: r.date ?? "",
    day: r.day ?? r.days[0] ? dayName((r.day ?? r.days[0]) as number, locale) : "",
    start: r.start_period ? (PERIODS[r.start_period - 1]?.start ?? "") : "",
    end: r.end_period ? (PERIODS[r.end_period - 1]?.end ?? "") : "",
    weeks: r.weeks.length ? weeksLabel(r.weeks) : "",
    students: r.enrolment,
    mode: r.mode ? t(`studio.mode.${r.mode as "F2F"}`) : "",
    rooms: r.requested_room_codes.join(", ") || (r.requested_building ? t("studio.slot.block", { b: r.requested_building }) : ""),
    needs: r.requested_tags.map((x) => label.get(x) ?? x).join(", "),
    count: r.requested_room_count ?? null,
    venue: r.requested_venue_text ?? "",
    inPlan: t(isLeftOut(r.id) ? "common.no" : "common.yes"),
  }));
  type Row = (typeof flat)[number];
  const col = (key: keyof Row & string, name: string, type?: "number"): ChartColumn<Row> => ({ key, label: name, kind: type });
  const exam = kind === "EXAM";
  const columns = [
    col("course", t("studio.classes.col.course")),
    col("name", t("studio.classes.csv.name")),
    ...(exam ? [] : [col("section", t("studio.classes.csv.section"))]),
    col("program", t("studio.classes.col.program")),
    col("faculty", t("studio.classes.faculty")),
    col("year", t("studio.classes.col.year"), "number"),
    ...(exam ? [col("date", t("studio.classes.col.date"))] : []),
    col("day", t("common.day")),
    col("start", t("studio.slot.from")),
    col("end", t("studio.slot.to")),
    ...(exam ? [] : [col("weeks", t("studio.classes.col.weeks"))]),
    col("students", t("studio.classes.col.students"), "number"),
    ...(exam ? [col("count", t("studio.classes.col.roomsNeeded"), "number")] : [col("mode", t("studio.classes.col.mode"))]),
    col("rooms", t("studio.classes.col.rooms")),
    ...(exam ? [col("venue", t("studio.classes.col.venue"))] : [col("needs", t("studio.classes.needs"))]),
    col("inPlan", t("studio.classes.inPlan")),
  ];
  return toCsv(flat, columns, locale);
}

export function downloadClasses(rows: readonly ClassRow[], options: Options): void {
  downloadText(csvFilename(options.kind === "EXAM" ? "exams" : "classes"), classesCsv(rows, options));
}
