"use client";
/**
 * Round 19 (FL-R19-NAI-005): the period chips of the booking sheet were a tab stop each, 18 between the heading and the
 * note. They are one now: Tab enters on the chip used last (else the first chosen one), the arrows walk without choosing,
 * Home / End jump, Space or Enter toggles (the chip's own press).
 */
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Chip } from "@/components/ui/chip";

export interface ToggleChip {
  id: number;
  label: ReactNode;
  selected: boolean;
}

export function ChipToggleGroup({ items, onToggle, className, chipClassName }: { items: readonly ToggleChip[]; onToggle: (index: number) => void; className?: string; chipClassName?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [last, setLast] = useState<number | null>(null);
  const stop = last !== null && last < items.length ? last : Math.max(0, items.findIndex((i) => i.selected));
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const end = items.length - 1;
    const next = { ArrowRight: stop + 1, ArrowDown: stop + 1, ArrowLeft: stop - 1, ArrowUp: stop - 1, Home: 0, End: end }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    ref.current?.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")[next > end ? 0 : next < 0 ? end : next]?.focus();
  };
  return (
    <div ref={ref} className={className} onKeyDown={onKeyDown}>
      {items.map((c, i) => (
        <Chip key={c.id} size="md" selected={c.selected} tabIndex={i === stop ? 0 : -1} onFocus={() => setLast(i)} onSelectedChange={() => onToggle(i)} className={chipClassName} data-period-id={c.id}>
          {c.label}
        </Chip>
      ))}
    </div>
  );
}
