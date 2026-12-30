import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { SeatRangeFilter, seatBars, seatThumbs, type SeatRange } from "./seat-range";

const CAPS = [12, 25, 30, 30, 60, 60, 120];

describe("the seats range of /rooms", () => {
  it("counts every room once and leaves no bar above the largest", () => {
    const bars = seatBars(CAPS);
    expect(bars.reduce((n, b) => n + b.n, 0)).toBe(CAPS.length);
    expect(bars.at(-1)).toEqual({ from: 100, to: null, n: 1 });
    expect(bars.find((b) => b.from === 30)!.n).toBe(2);
  });

  it("an old link with a minimum between two steps keeps its place", () => {
    const bars = seatBars(CAPS);
    expect(seatThumbs(bars, { min: 0, max: null })).toEqual([0, bars.length]);
    expect(bars[seatThumbs(bars, { min: 35, max: null })[0]]!.from).toBe(30);
    expect(seatThumbs(bars, { min: 60, max: 79 })).toEqual([5, 6]);
  });

  it("moving an end changes the range; each end has its own name; clearing resets", () => {
    let last: SeatRange = { min: 0, max: null };
    function Host() {
      const [v, setV] = useState<SeatRange>({ min: 0, max: null });
      return <SeatRangeFilter capacities={CAPS} value={v} onChange={(r) => { last = r; setV(r); }} />;
    }
    render(<I18nProvider initialLocale="tr"><Host /></I18nProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Koltuk: Hepsi" }));
    fireEvent.change(screen.getByLabelText("En az koltuk", { selector: "input" }), { target: { value: "2" } });
    expect(last).toEqual({ min: 30, max: null });
    fireEvent.change(screen.getByLabelText("En çok koltuk", { selector: "input" }), { target: { value: "6" } });
    expect(last).toEqual({ min: 30, max: 79 });
    expect(screen.getByRole("status")).toHaveTextContent("4 derslik");
    expect(screen.getByRole("button", { name: "Koltuk: 30–79", hidden: true })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Filtreleri temizle" }));
    expect(last).toEqual({ min: 0, max: null });
  });
});
