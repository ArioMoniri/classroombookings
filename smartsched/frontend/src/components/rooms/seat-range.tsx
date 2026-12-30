"use client";
/**
 * The seats filter of /rooms: how many rooms there are of each size, and a range over it. Both ends are whole steps, so
 * the bars inside the range are exactly the rooms the list keeps. One button in the toolbar's old place for "en az
 * koltuk"; inside the phone's filter sheet the chart shows directly.
 */
import { ChevronDown } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

const STEPS = [0, 20, 30, 40, 50, 60, 80, 100, 150, 200, 300, 500];

export type SeatRange = { min: number; max: number | null };

/** Bars from the smallest to the largest room: `[from, to)`, the last one open. */
export function seatBars(capacities: readonly number[]): { from: number; to: number | null; n: number }[] {
  const top = Math.max(0, ...capacities);
  const from = STEPS.filter((s) => s <= top);
  return from.map((a, i) => {
    const b = from[i + 1] ?? null;
    return { from: a, to: b, n: capacities.filter((c) => c >= a && (b === null || c < b)).length };
  });
}

/** The two slider positions of a range (0 … bars.length); a value between two steps snaps outwards. */
export function seatThumbs(bars: ReturnType<typeof seatBars>, r: SeatRange): [number, number] {
  let lo = 0;
  bars.forEach((b, i) => {
    if (b.from <= r.min) lo = i;
  });
  const hit = r.max === null ? -1 : bars.findIndex((b) => b.to !== null && r.max! < b.to);
  return [lo, Math.max(lo + 1, hit < 0 ? bars.length : hit + 1)];
}

export function seatText(r: SeatRange, t: ReturnType<typeof useI18n>["t"]): string {
  if (r.max === null) return r.min ? t("roomsV2.seatsFrom", { n: r.min }) : t("roomsV2.any");
  return r.min ? t("roomsV2.seatsBetween", { a: r.min, b: r.max }) : t("roomsV2.seatsTo", { n: r.max });
}

export function SeatRangeFilter({ capacities, value, onChange, inline }: { capacities: readonly number[]; value: SeatRange; onChange: (r: SeatRange) => void; inline?: boolean }) {
  const { t } = useI18n();
  const on = value.min > 0 || value.max !== null;
  const text = `${t("roomsV2.seatsLabel")}: ${seatText(value, t)}`;
  const chart = <SeatChart capacities={capacities} value={value} onChange={onChange} />;
  if (inline) {
    return (
      <section aria-label={t("roomsV2.seatsLabel")} className="flex flex-col gap-2">
        <p className="type-callout font-medium">{text}</p>
        {chart}
      </section>
    );
  }
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="outline" size="sm" className={cn("shrink-0 font-normal", on && "border-tint text-tint-text")} data-testid="rooms-seats">
            <span className="tnum">{text}</span>
            <ChevronDown className="text-label-2" aria-hidden />
          </Button>
        }
      />
      <PopoverContent align="start" className="w-72 gap-3 p-4" aria-label={t("roomsV2.seatsLabel")}>
        {chart}
        {on ? (
          <Button variant="ghost" size="sm" className="self-start" onClick={() => onChange({ min: 0, max: null })}>
            {t("roomsV2.clearFilters")}
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function SeatChart({ capacities, value, onChange }: { capacities: readonly number[]; value: SeatRange; onChange: (r: SeatRange) => void }) {
  const { t } = useI18n();
  const bars = useMemo(() => seatBars(capacities), [capacities]);
  if (bars.length < 2) return null;
  const [lo, hi] = seatThumbs(bars, value);
  const most = Math.max(1, ...bars.map((b) => b.n));
  const kept = bars.slice(lo, hi).reduce((n, b) => n + b.n, 0);
  const edge = (i: number) => (i >= bars.length ? t("roomsV2.any") : String(bars[i]!.from));
  return (
    <div className="flex flex-col gap-1" data-testid="seat-chart">
      <div aria-hidden className="flex h-16 items-end gap-0.5 px-2">
        {bars.map((b, i) => (
          <span key={b.from} data-kept={i >= lo && i < hi} className={cn("min-h-px flex-1 rounded-t-xs", i >= lo && i < hi ? "bg-tint" : "bg-fill-1")} style={{ height: `${(b.n / most) * 100}%` }} />
        ))}
      </div>
      <Slider
        min={0}
        max={bars.length}
        step={1}
        minStepsBetweenValues={1}
        value={[lo, hi]}
        onValueChange={(v) => {
          const [a, b] = Array.isArray(v) ? (v as [number, number]) : [lo, hi];
          onChange({ min: bars[a]?.from ?? 0, max: b >= bars.length ? null : bars[b]!.from - 1 });
        }}
        thumbLabel={(i) => t(i === 0 ? "roomsV2.minCapacity" : "roomsV2.maxCapacity")}
        thumbText={(v, i) => (i === 0 ? edge(v) : v >= bars.length ? t("roomsV2.any") : String(bars[v]!.from - 1))}
        className="pointer-coarse:py-3"
      />
      <p className="flex justify-between type-caption text-label-2 tnum">
        <span>{bars[0]!.from}</span>
        <span role="status">{t("roomsV2.seatsKept", { n: kept })}</span>
        <span>{Math.max(...capacities)}</span>
      </p>
    </div>
  );
}
