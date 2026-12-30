"use client";
/**
 * W3E-16: one line above the quick reserve form. The person types a wish and presses Enter (or "Doldur"); the form's
 * own fields are filled and the box says what it understood, what it has to ask, and which words it did not use.
 * It sends nothing: the form below, its checks and its one button stay the only way to book or request.
 * Before anything is typed only the input is on screen (the owner found the interface crowded).
 */
import Link from "next/link";
import { useRef, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

export interface BoxQuestion {
  key: string;
  text: string;
  options: { label: string; pick: () => void }[];
}

export function ReserveTextBox({
  value,
  onChange,
  onRead,
  ready,
  nothing,
  understood,
  questions,
  notes,
  unknown,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  onRead: () => void;
  /** the institution's date is known */
  ready: boolean;
  /** a line was read and none of the form's fields was in it */
  nothing: boolean;
  understood: readonly string[];
  questions: readonly BoxQuestion[];
  /** what does not fit, with a link when another page can do it */
  notes: readonly { text: string; href?: string }[];
  unknown: readonly string[];
  className?: string;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLInputElement>(null);
  const onKeyDown = (e: KeyboardEvent) => {
    // Ctrl/⌘ + Enter submits the form from anywhere on the page; here it must never book what was chosen before
    if (e.key === "Enter") e.stopPropagation();
  };
  return (
    <div className={cn("min-w-0", className)} data-testid="qr-text">
      <form
        className="flex min-w-0 gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready) return;
          onRead();
          // the phone keyboard would cover the fields that were just filled
          if (window.matchMedia?.("(pointer: coarse)").matches) ref.current?.blur();
        }}
      >
        <Input ref={ref} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} maxLength={200} enterKeyHint="go" autoComplete="off" aria-label={t("quickReserve.text.label")} placeholder={t("quickReserve.text.placeholder")} className="flex-1 pointer-coarse:min-h-11" data-testid="qr-text-input" />
        {value.trim() ? (
          <Button type="submit" variant="outline" className="shrink-0 pointer-coarse:min-h-11" disabled={!ready} data-testid="qr-text-read">
            {t("quickReserve.text.fill")}
          </Button>
        ) : null}
      </form>
      <div role="status" aria-live="polite" className="mt-2 flex flex-col gap-1 empty:mt-0" data-testid="qr-text-result">
        {understood.length ? (
          <p className="type-callout text-label-1" data-testid="qr-text-understood">
            <span className="text-label-2">{t("quickReserve.text.understood")}</span> {understood.join(" · ")}
          </p>
        ) : null}
        {nothing ? <p className="type-callout text-label-2">{t("quickReserve.text.nothing")}</p> : null}
        {notes.map((n) => (
          <p key={n.text} className="type-callout text-status-warning-fg" data-testid="qr-text-note">
            {n.text}{" "}
            {n.href ? (
              <Link href={n.href} className="font-medium text-tint-text underline underline-offset-2">
                {t("quickReserve.empty.advanced")}
              </Link>
            ) : null}
          </p>
        ))}
        {unknown.length ? (
          <p className="type-callout break-words text-label-2" data-testid="qr-text-unknown">
            {t("quickReserve.text.unknown", { words: unknown.join(", ") })}
          </p>
        ) : null}
        {questions.map((q) => (
          <div key={q.key} role="group" aria-label={q.text} className="flex flex-col gap-1" data-testid="qr-text-ask">
            <p className="type-callout font-medium text-label-1">{q.text}</p>
            {q.options.length ? (
              <div className="flex flex-wrap gap-2">
                {q.options.map((o) => (
                  <Chip key={o.label} className="pointer-coarse:min-h-11" onClick={o.pick}>
                    {o.label}
                  </Chip>
                ))}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
