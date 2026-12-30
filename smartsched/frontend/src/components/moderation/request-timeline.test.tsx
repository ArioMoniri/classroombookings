/**
 * FLT R4 #103: the whole term header is the toggle (the heading text expands "Bahar 2026", not only a 24 px chevron),
 * and the first term that has rows opens by default when the working term has none.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { HistoryItem, HistoryTerm } from "@/lib/api/moderation";
import { I18nProvider } from "@/lib/i18n/provider";
import { RequestTimeline, TermGroup } from "./request-timeline";

const item = {
  request_id: 1,
  section_id: 10,
  label: "PSY 278 §1",
  course_name: "Gelişim psikolojisi",
  verdict: "satisfied",
  verdict_text: { tr: "Karşılandı", en: "Satisfied" },
  source: "sheet",
  raw: { room_text: "B 406", notes: null, row: 12 },
  requested: { day: 2, days: [], start_period: 3, end_period: 4, rooms: ["B 406"], room_text: null, building: null, tags: [] },
  parsed: { rooms: ["B 406"], warnings: [] },
  definitive: { rooms: ["B 406"], text: null },
  assigned: null,
  reason: null,
  priority: { value: 0, source: "default" },
  planner_edits: [],
  teacher_preferences: [],
} as unknown as HistoryItem;

const term = (id: number, name: string, items: HistoryItem[]): HistoryTerm =>
  ({ term_id: id, term_code: `T${id}`, term_name: name, run: null, source: "planner", counts: { satisfied: items.length }, match_rate: null, items, bookings: [], learned: null }) as unknown as HistoryTerm;

const ui = (node: React.ReactNode) => render(<I18nProvider initialLocale="tr">{node}</I18nProvider>);

describe("Geçmişim term sections (FLT R4 #103)", () => {
  it("the header row is one button: clicking the heading text collapses and expands the list", async () => {
    ui(<TermGroup g={term(3, "Bahar 2026", [item])} canEdit={false} />);
    const toggle = screen.getByRole("button", { name: /Bahar 2026/ });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAttribute("aria-controls", "term-3-list");
    expect(toggle.className).toContain("pointer-coarse:min-h-11");
    expect(toggle.className).toContain("min-h-8");
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("Bahar 2026");
    expect(screen.getAllByTestId("timeline-row")).toHaveLength(1);
    await userEvent.click(screen.getByText("Bahar 2026"));
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTestId("timeline-row")).toBeNull();
    await userEvent.click(screen.getByText("Bahar 2026"));
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByTestId("timeline-row")).toHaveLength(1);
    // the chevron is decoration, not a second control
    expect(screen.getAllByRole("button")).toHaveLength(1); // the toggle only (the read-only priority is a label)
  });

  it("says when the request was recorded and when the wish was sent, by the Istanbul day (#226)", () => {
    const wish = { id: 5, status: "pending", kind: "room_preference", text: { tr: "PSY 213: derslik tercihi A 307", en: "" }, submitted_at: "2026-12-30T11:52:00+00:00", reason: null, instructor_id: 1 };
    ui(<TermGroup g={term(3, "Bahar 2026", [{ ...item, recorded_at: "2026-10-04T22:10:00Z", teacher_preferences: [wish] } as unknown as HistoryItem])} canEdit={false} />);
    expect(screen.getByTestId("timeline-row")).toHaveTextContent("Kaydedildi: 5 Eki 2026");
    expect(screen.getByTestId("timeline-wishes")).toHaveTextContent("PSY 213: derslik tercihi A 307 · Gönderildi: 30 Ara 2026");
  });

  it("with an empty working term the first term that has rows is open on mount; the working term stays first", () => {
    ui(<RequestTimeline terms={[term(1, "Güz 2026", []), term(2, "Yaz 2026", []), term(3, "Bahar 2026", [item])]} canEdit={false} />);
    const toggles = screen.getAllByRole("button", { name: /2026/ });
    expect(toggles.map((b) => b.textContent?.startsWith("Güz") || b.textContent?.startsWith("Yaz") || b.textContent?.startsWith("Bahar"))).toEqual([true, true, true]);
    expect(toggles[0]).toHaveTextContent("Güz 2026");
    expect(screen.getByRole("button", { name: /Bahar 2026/ })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByTestId("timeline-row")).toHaveLength(1);
  });

  it("when the working term has rows, the first two terms open and the third stays collapsed (unchanged)", () => {
    ui(<RequestTimeline terms={[term(1, "Güz 2026", [item]), term(2, "Yaz 2026", []), term(3, "Bahar 2026", [{ ...item, request_id: 2 }])]} canEdit={false} />);
    expect(screen.getByRole("button", { name: /Bahar 2026/ })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getAllByTestId("timeline-row")).toHaveLength(1);
  });
});
