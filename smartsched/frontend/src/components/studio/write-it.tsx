"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, PenLine, ScanText } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { AiNotice } from "@/components/admin/ai/ai-kit";
import { AiUsageBanner } from "@/components/admin/ai/my-ai-usage";
import { Button } from "@/components/ui/button";
import { BusyGlyph, busyProps } from "@/components/ui/busy-label";
import { Textarea } from "@/components/ui/textarea";
import { aiKeys } from "@/lib/api/ai-admin";
import { api } from "@/lib/api/endpoints";
import { HttpError } from "@/lib/api/client";
import type { Extraction, Unparsed } from "@/lib/api/studio-schemas";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { useStudio, useStudioStore } from "./studio-context";
import { pairLang } from "@/lib/i18n";
import { refusedAsDecisions, splitRefused } from "./refused";
import { BareButton } from "@/components/shell/bare-button";
import { MicButton } from "@/components/voice";
import { chipPrefill } from "./chip-prefill";
import { findSource } from "./find-source";
import { useStudioData } from "./studio-data";
import { UnclearVenues } from "./unclear-venues";
import type { BuilderPrefill } from "./template-gallery";

/** A coded AI gateway refusal (guardrail 422, limit / rate 429: `detail {code, message_tr, message_en}`) in the UI
 *  language, or null for any other error. */
export function aiRefusalText(e: unknown, lang: "tr" | "en"): string | null {
  if (!(e instanceof HttpError) || !e.detail || typeof e.detail !== "object") return null;
  const outer = e.detail as Record<string, unknown>;
  const d = (outer.detail && typeof outer.detail === "object" ? outer.detail : outer) as Record<string, unknown>;
  const text = lang === "tr" ? d.message_tr : d.message_en;
  return typeof text === "string" && text ? text : null;
}

const CHIPS: MessageKey[] = ["studio.write.chip.tip", "studio.write.chip.evening", "studio.write.chip.sameRoom", "studio.write.chip.fit", "studio.write.chip.pharmacy", "studio.write.chip.nursing", "studio.write.chip.a204", "studio.write.chip.examGap"];

/** Case, spaces, apostrophe variants and a final full stop do not make a typed sentence differ from an example. */
function foldExample(s: string): string {
  return s
    .replace(/[’‘`´']/g, "")
    .toLocaleLowerCase("tr-TR")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!]+$/, "");
}

/** The example chip whose text equals `text` once folded, or null (round-3 #72: Enter without an AI key opens
 *  that chip's template instead of doing nothing). */
export function exampleFor<K extends string>(text: string, chips: readonly { key: K; label: string }[]): K | null {
  const folded = foldExample(text);
  if (!folded) return null;
  return chips.find((c) => foldExample(c.label) === folded)?.key ?? null;
}

/** The sentence behind the suggestion under the pointer, marked over the text box. A text box cannot colour part of its
 *  text, so the same text lies on top, transparent and out of reach, with only the mark visible. */
function SourceMark({ area, text }: { area: React.RefObject<HTMLTextAreaElement | null>; text: string }) {
  const quote = useStudioStore((s) => s.sourceQuote);
  const layer = useRef<HTMLDivElement>(null);
  const at = quote ? findSource(text, quote) : null;
  useLayoutEffect(() => {
    const [from, to] = [area.current, layer.current];
    if (!from || !to) return;
    // the box's own text metrics (font, padding, width without its scroll bar), so every line breaks at the same word
    const style = getComputedStyle(from);
    for (const k of ["font", "letterSpacing", "padding", "textAlign"] as const) to.style[k] = style[k];
    Object.assign(to.style, { left: `${from.clientLeft}px`, top: `${from.clientTop}px`, width: `${from.clientWidth}px`, height: `${from.clientHeight}px` });
    const follow = () => void (to.scrollTop = from.scrollTop);
    follow();
    from.addEventListener("scroll", follow, { passive: true });
    return () => from.removeEventListener("scroll", follow);
  });
  if (!at) return null;
  return (
    <div ref={layer} aria-hidden className="pointer-events-none absolute overflow-hidden break-words whitespace-pre-wrap text-transparent" data-testid="source-mark">
      {text.slice(0, at[0])}
      <mark className="rounded-xs bg-tint/25 text-transparent">{text.slice(...at)}</mark>
      {text.slice(at[1])}
    </div>
  );
}

/** (a) "Write it in your own words" (TR/EN) → POST /terms/{id}/elicit → review tray.
 *  Without an AI key an example chip opens its template pre-filled instead (round-1 T-R1-46): `onOpenTemplate`. */
export function WriteIt({ noKey, onOpenTemplate }: { noKey: boolean; onOpenTemplate?: (prefill: BuilderPrefill) => void }) {
  const { t, locale } = useI18n();
  const { termId, store, goStep, meta, kind, sentence, isAdmin } = useStudio();
  const { rooms } = useStudioData();
  const text = useStudioStore((s) => s.nlText);
  const setNlText = useStudioStore((s) => s.setNlText);
  const setText = (v: string | ((prev: string) => string)) => setNlText(typeof v === "function" ? v(store.getState().nlText) : v);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // the settings load after the first render: derive from the prop (useState(noKey) froze the first value)
  const [keyRejected, setKeyRejected] = useState(false);
  const keyMissing = noKey || keyRejected;
  const [unparsed, setUnparsed] = useState<Unparsed[]>([]);
  const area = useRef<HTMLTextAreaElement>(null);
  const qc = useQueryClient();
  // without a key a typed sentence that equals an example opens that example's template (M-29 chips without AI),
  // from Enter and from the button, which otherwise says why it is off instead of being silently dead (#72)
  const prefillFor = (k: MessageKey) => (onOpenTemplate ? chipPrefill(k, { templates: meta?.templates ?? [], programs: sentence.programs, rooms, kind }) : null);
  const matched = keyMissing ? exampleFor(text, CHIPS.map((k) => ({ key: k, label: t(k) }))) : null;
  const matchedPrefill = matched ? prefillFor(matched) : null;
  const openMatched = (): boolean => {
    if (!matchedPrefill) return false;
    onOpenTemplate?.(matchedPrefill);
    return true;
  };

  const insert = (phrase: string) => {
    const el = area.current;
    if (!el) return setText((v) => `${v}${v && !/[.;\n]\s*$/.test(v) ? ". " : ""}${phrase}`);
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const before = text.slice(0, start);
    const sep = before && !/[.;\n]\s*$/.test(before) ? ". " : "";
    const next = `${before}${sep}${phrase}${text.slice(end)}`;
    setText(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = before.length + sep.length + phrase.length;
      el.setSelectionRange(pos, pos);
    });
  };

  /** proposals go to the review tray, whatever they were read from */
  const take = (res: Extraction) => {
    const stamp = Date.now();
    const { usable, refused: against } = splitRefused(res.proposals);
    store.getState().addTray(usable.map((proposal, i) => ({ key: `nl-${stamp}-${i}`, origin: "nl" as const, state: "pending" as const, type: "rule" as const, proposal })));
    store.getState().addTray(res.section_edits.map((edit, i) => ({ key: `nle-${stamp}-${i}`, origin: "nl" as const, state: "pending" as const, type: "edit" as const, edit })));
    // refused by the AI source policy: the planner decides, with the reason (never dropped silently)
    setUnparsed([...refusedAsDecisions(against), ...res.unparsed]);
    if (!res.proposals.length && !res.section_edits.length && !res.unparsed.length) setError(t("studio.write.nothing"));
  };
  const refused = (e: unknown) => {
    const refusal = aiRefusalText(e, pairLang(locale));
    if (refusal) setError(refusal);
    else if (e instanceof HttpError && e.status === 409) setKeyRejected(true);
    else setError(t("studio.write.aiError", { reason: e instanceof Error ? e.message : String(e) }));
  };
  const analyse = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      take(await api.studio.elicit(termId, text, pairLang(locale)));
    } catch (e) {
      refused(e);
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: aiKeys.me }); // the near / at-limit banner follows this call's tokens
    }
  };

  return (
    <div className="space-y-2" data-testid="write-it">
      <label htmlFor="studio-write" className="flex items-center gap-1.5 text-sm font-medium">
        <PenLine className="size-4 text-label-2" aria-hidden /> {t("studio.write.label")}
      </label>
      <div className="relative">
      <Textarea
        id="studio-write"
        ref={area}
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            if (!openMatched()) void analyse();
          } else if (e.key === "Enter" && !e.shiftKey && !e.altKey && keyMissing && matchedPrefill) {
            e.preventDefault();
            e.stopPropagation();
            openMatched();
          }
        }}
        placeholder={t("studio.write.placeholder")}
        aria-describedby="studio-write-hint"
        className="field-sizing-content max-h-64 min-h-20 resize-y"
        lang={locale}
        data-testid="rule-composer-input"
      />
      <SourceMark area={area} text={text} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={() => {
            if (!openMatched()) void analyse();
          }}
          {...busyProps(busy, !text.trim() || (keyMissing && !matchedPrefill))}
          aria-describedby={keyMissing ? "nl-analyse-reason" : undefined}
          data-testid="nl-analyse"
          aria-keyshortcuts="Meta+Enter"
        >
          {busy ? <BusyGlyph /> : <ScanText aria-hidden />}
          {busy ? t("studio.write.reading") : t("studio.write.analyse")}
        </Button>
        {keyMissing ? (
          // the visible reason the button is off (round-4 strings: `studio.write.analyseOff`)
          <span id="nl-analyse-reason" className="text-xs text-status-warning-fg" data-testid="nl-analyse-reason">
            {t("studio.write.analyseOff")}
          </span>
        ) : null}
        <MicButton target="rules" fieldRef={area} disabled={busy} />
        <span id="studio-write-hint" className="text-xs text-label-2">
          {t("studio.write.hint")}
        </span>
      </div>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label={t("studio.write.suggestions")}>
        {CHIPS.map((k) => {
          // no key: the chip opens the structured template that says the same, pre-filled from the term's data; the
          // sentence alone would be a dead end ("Kurala çevir" needs AI; round-1 R1-S-08 / R1-M-13)
          const prefill = keyMissing ? prefillFor(k) : null;
          return (
            <BareButton key={k} onClick={() => (prefill ? onOpenTemplate?.(prefill) : insert(t(k)))} className="shrink-0 rounded-full border bg-background px-2.5 py-1 text-xs hover:bg-fill-2 pointer-coarse:min-h-11" data-testid="example-chip" data-opens={prefill ? "template" : "text"}>
              {t(k)}
            </BareButton>
          );
        })}
      </div>
      <UnclearVenues onRead={(res) => (setError(null), take(res))} onError={refused} onRule={onOpenTemplate ? (eventIds) => onOpenTemplate({ templateId: "prefer_rooms", eventIds }) : undefined} />
      <AiUsageBanner />
      <AiNotice feature="rules" />
      {keyMissing ? (
        // AI lives under Kurulum › Yapay zekâ (/admin/ai) since PR #5: the notice names the live nav words and links
        // administrators there (#72); `studio.write.noKeyOpen` wraps the link (round-4 strings)
        <p role="note" className="rounded-md bg-status-warning px-2.5 py-1.5 text-xs text-status-warning-fg" data-testid="no-key">
          {t("studio.write.noKey")}{" "}
          {isAdmin
            ? (() => {
                const [before, after] = t("studio.write.noKeyOpen", { link: "\u2063" }).split("\u2063");
                return (
                  <>
                    {before}
                    <Link href="/admin/ai" className="font-medium underline underline-offset-2" data-testid="no-key-open">
                      {t("nav.hub.setup")} › {t("aiAdmin.nav")}
                    </Link>
                    {after}
                  </>
                );
              })()
            : null}
          {isAdmin && onOpenTemplate ? " · " : ""}
          {onOpenTemplate ? t("studio.write.noKeyChips") : ""}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="flex items-center gap-1.5 text-xs text-status-infeasible-fg">
          <AlertTriangle className="size-3.5" aria-hidden /> {error}
        </p>
      ) : null}
      {unparsed.length ? (
        <ul className="space-y-1.5" aria-label={t("studio.write.unparsedTitle")}>
          {unparsed.map((u, i) => (
            <li key={`${u.text}-${i}`} className="rounded-md border border-status-warning-border bg-status-warning px-2.5 py-1.5 text-xs text-status-warning-fg" data-testid="unparsed-note">
              {u.decision ? t("studio.write.decision", { text: u.text, reason: u.reason }) : t("studio.write.unparsed", { text: u.text, reason: u.reason })}{" "}
              <span className="inline-flex flex-wrap gap-2">
                {/hafta|week/i.test(`${u.text} ${u.reason}`) ? (
                  <BareButton className="font-medium underline underline-offset-2" onClick={() => goStep("classes")}>
                    {t("studio.write.editWeeks")}
                  </BareButton>
                ) : null}
                <BareButton className="font-medium underline underline-offset-2" onClick={() => setUnparsed((l) => l.filter((_, j) => j !== i))}>
                  {t("studio.write.keepNote")}
                </BareButton>
                <BareButton
                  className="font-medium underline underline-offset-2"
                  onClick={() => {
                    setText(u.text);
                    setUnparsed((l) => l.filter((_, j) => j !== i));
                    area.current?.focus();
                  }}
                >
                  {t("studio.write.rephrase")}
                </BareButton>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
