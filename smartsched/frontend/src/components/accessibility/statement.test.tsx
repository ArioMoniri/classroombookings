import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { crbs } from "@/lib/api/crbs";
import type { Locale } from "@/lib/i18n";
import { I18nProvider } from "@/lib/i18n/provider";
import { AccessibilityStatement, DRAGS } from "./statement";

/** Every file that listens for a drag, and the row of the statement that gives its other way. */
const DRAG_FILES: Record<string, (typeof DRAGS)[number][]> = {
  "components/timetable/time-grid.tsx": ["move", "resize", "create", "select"],
  "components/timetable/event-chip.tsx": ["move", "resize"],
  "components/timetable/day-timeline.tsx": ["move", "create"],
  "components/timetable/week-scrubber.tsx": ["weeks"],
  "components/bookings/booking-grid.tsx": ["span"],
  "components/admin/sessions-admin.tsx": ["paint"],
  "components/admin/sortable-list.tsx": ["sort"],
  "components/ui/data-table/parts.tsx": ["columns", "sort"],
  "components/classes/class-cards.tsx": ["swipe"],
  "components/ui/glisse/sheet-gesture.ts": ["sheet"],
  "components/helper/sheet-drag.ts": ["sheet"],
  "components/voice/mic-button.tsx": ["voice"],
  "components/ui/slider.tsx": ["slider"],
  "components/studio/hardness-control.tsx": ["slider"],
  "components/helper/file-drop.tsx": ["file"],
  "components/import/kind-drop.tsx": ["file"],
  "components/import/magnetic-drop.tsx": ["file"],
  "components/onboarding/file-drop.tsx": ["file"],
  "components/studio/upload-panel.tsx": ["file"],
};
/** pointer listeners that are not a drag: the press light, pointer-following tooltips; and vendored parts */
const NOT_A_DRAG = ["components/ui/glisse/press.ts", "components/ui/beui/"];
const LISTENS = /onPointerMove=|"pointermove"|DndContext|\bdrag=\{|onDrop=|SliderPrimitive|type="range"|setPointerCapture/;

const SRC = resolve(process.cwd(), "src");
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : /\.tsx?$/.test(f.name) && !/\.test\./.test(f.name) ? [join(dir, f.name)] : []));

function show(locale: Locale, website: string | null = null) {
  vi.spyOn(crbs.org, "public").mockResolvedValue({ name: "Örnek Üniversitesi", website, maintenance_mode: false, ldap_enabled: false, setup_required: false });
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale={locale}>
        <AccessibilityStatement />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

describe("accessibility statement (W3E-03)", () => {
  it.each([
    ["tr", "Erişilebilirlik bildirimi"],
    ["en", "Accessibility statement"],
  ] as const)("reads in %s, with a way without a drag for every drag", async (locale, title) => {
    show(locale);
    expect(await screen.findByRole("heading", { level: 1, name: title })).toBeInTheDocument();
    expect(screen.getAllByTestId("statement-drag")).toHaveLength(DRAGS.length);
    expect(document.body.textContent).not.toMatch(/accessibility\.[a-z]/);
  });

  it("links the organisation's website only when it is a web address", async () => {
    show("tr", "https://ornek.edu.tr");
    expect(await screen.findByRole("link", { name: "Örnek Üniversitesi web sitesi" })).toHaveAttribute("href", "https://ornek.edu.tr");
  });

  it("knows every drag in the interface", () => {
    const found = files(SRC)
      .map((f) => ({ rel: relative(SRC, f).split("\\").join("/"), text: readFileSync(f, "utf8") }))
      .filter((f) => LISTENS.test(f.text) && !NOT_A_DRAG.some((n) => f.rel.startsWith(n)))
      .map((f) => f.rel);
    expect(found.filter((f) => !(f in DRAG_FILES)), "a new drag: give it a tap or keyboard way and a row in the statement").toEqual([]);
    expect(Object.keys(DRAG_FILES).filter((f) => !found.includes(f))).toEqual([]);
    expect(new Set(Object.values(DRAG_FILES).flat())).toEqual(new Set(DRAGS));
  });
});
