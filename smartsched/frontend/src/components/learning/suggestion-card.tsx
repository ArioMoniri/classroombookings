"use client";
/**
 * One learned suggestion (phase19-suggestions.md §5, motion.md §3.10): a proposed SOFT preference plus its
 * evidence, never applied by itself. Dashed = not applied yet. Header kind + confidence word and 3-step meter,
 * the claim, what accepting adds (the backend's own sentence), the evidence (collapsed, "Kanıtı göster"), and
 * three actions: Kabul et (soft only, weight Düşük / Normal), Reddet (with an optional reason), Ertele.
 * Kabul et is for this term; a planning administrator may also accept it as persistent (remembered as the
 * person's preference, still never applied in a later term without a person accepting it there).
 * After an action the card collapses to a one-line receipt with Geri al (restore); the list removes it
 * after 8 s unless it has focus or hover. Keys on the card: a accept · d dismiss · s snooze · Enter evidence.
 *
 * Round 5 (F-06 S04 / M-04): the reject reasons have a fifth chip "Diğer neden" that reveals a labelled field
 * (#116); on phones the weight menu, the snooze options and the reject reasons open as bottom sheets with 44 px
 * options (#117, desktop keeps the dropdowns); a working control keeps its focus (`busy`, #115).
 */
import { CheckCircle2, ChevronDown, Clock, Repeat2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ResponsiveDialog } from "@/components/moderation/responsive-dialog";
import { usePhone } from "@/components/moderation/use-media";
import type { SnoozeUntil, Suggestion } from "@/lib/api/learning";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n";
import { springs, tween, useReduce } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { ACCEPT_WEIGHTS, evidenceText, levelCode, meterSteps } from "./learning-model";

export type Receipt = { kind: "accepted"; constraintId: number | null; scope: "term" | "persistent" } | { kind: "dismissed" } | { kind: "snoozed"; until: SnoozeUntil };

const DISMISS_REASONS = ["stale", "wrongPerson", "differentTerm"] as const;
const SNOOZE: readonly SnoozeUntil[] = ["next_solve", "P7D", "next_term"];
const EVIDENCE_LAYOUT_MAX = 40;
/** a phone sheet option: full width, 44 px, text at the start (MOBILE M-02 / M-04) */
const SHEET_OPTION = "h-11 w-full justify-start";
/** focus a node the moment it mounts (a callback ref: no effect, no timer) */
const focusOnMount = (el: HTMLElement | null) => el?.focus();

export function ConfidenceMeter({ confidence, label }: { confidence: number; label: string }) {
  const steps = meterSteps(confidence);
  return (
    <span role="meter" aria-valuemin={0} aria-valuemax={1} aria-valuenow={Number(confidence.toFixed(2))} aria-valuetext={label} className="inline-flex items-center gap-0.5" data-steps={steps}>
      {[1, 2, 3].map((i) => (
        <span key={i} aria-hidden className={cn("h-2.5 w-1.5 rounded-sm", i <= steps ? "bg-label-1/60" : "bg-fill-2")} />
      ))}
    </span>
  );
}

/** the phone form of a card menu (M-04): a bottom sheet whose first option takes the focus; Esc / back closes */
function OptionSheet({ open, onClose, title, testId, children }: { open: boolean; onClose: () => void; title: string; testId: string; children: ReactNode }) {
  const { t } = useI18n();
  // the sheet's initial focus: the first option (read from the group when it mounts, before the sheet focuses)
  const first = useRef<HTMLElement | null>(null);
  return (
    <ResponsiveDialog open={open} onOpenChange={(o) => !o && onClose()} title={title} initialFocus={first} testId={testId} footer={<Button type="button" variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>}>
      <div
        ref={(el) => {
          first.current = el?.querySelector<HTMLElement>("button, input") ?? el ?? null;
        }}
        className="flex flex-col gap-1"
        role="group"
        aria-label={title}
      >
        {children}
      </div>
    </ResponsiveDialog>
  );
}

export function SuggestionCard({
  s,
  canAct,
  receipt,
  busy,
  onAccept,
  onReject,
  onSnooze,
  onUndo,
  onHold,
  onAcceptPersistent,
  compact = false,
}: {
  s: Suggestion;
  canAct: boolean;
  receipt?: Receipt;
  busy?: boolean;
  onAccept: (weight: number) => void;
  onReject: (reason?: string) => void;
  onSnooze: (until: SnoozeUntil) => void;
  onUndo?: () => void;
  /** planning.admin only: accept as a persistent preference (the list confirms first) */
  onAcceptPersistent?: (weight: number) => void;
  /** the receipt is focused / hovered: the list must not remove it yet */
  onHold?: (held: boolean) => void;
  compact?: boolean;
}) {
  const { t, locale, n } = useI18n();
  const lang = locale === "tr" ? "tr" : "en";
  const reduce = useReduce();
  const phone = usePhone();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [dismissing, setDismissing] = useState(false);
  const [other, setOther] = useState("");
  const [otherOpen, setOtherOpen] = useState(false);
  // phone: which bottom sheet is open (the weight menu or the snooze options; the reject reasons follow `dismissing`)
  const [sheet, setSheet] = useState<null | "weight" | "snooze">(null);
  const firstChip = useRef<HTMLButtonElement>(null);
  const level = levelCode(s);
  const levelWord = t(`learning.level.${level}`);
  const evidence = evidenceText(s, lang);
  const kind = t(`learning.kind.${s.attribute}` as MessageKey);
  const terms = s.evidence.terms ?? [];
  const layout = !reduce && terms.length <= EVIDENCE_LAYOUT_MAX;
  const working = !!busy;

  useEffect(() => {
    if (dismissing && !phone) firstChip.current?.focus();
  }, [dismissing, phone]);

  const closeReasons = () => {
    setDismissing(false);
    setOtherOpen(false);
    setOther("");
  };

  // decided: the reasons are done with. Kept open they came back with "Geri al", on phones as a sheet over the card (#115)
  if (receipt && dismissing) closeReasons();

  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget || !canAct || receipt) return;
    if (e.key === "a") onAccept(ACCEPT_WEIGHTS.normal);
    else if (e.key === "d") setDismissing(true);
    else if (e.key === "s") onSnooze("next_solve");
    else if (e.key === "Enter") setOpen((o) => !o);
    else return;
    e.preventDefault();
  };

  if (receipt) {
    const text = receipt.kind === "accepted" ? (receipt.scope === "persistent" ? t("learning.receipt.acceptedPersistent") : t("learning.receipt.accepted")) : receipt.kind === "dismissed" ? t("learning.receipt.dismissed") : t("learning.receipt.snoozed", { until: t(`learning.snooze.${receipt.until}`) });
    return (
      <motion.div
        layout={!reduce}
        transition={springs.smooth}
        role="status"
        data-testid="suggestion-receipt"
        data-kind={receipt.kind}
        data-suggestion-id={s.id}
        className="flex flex-wrap items-center gap-2 rounded-xl border border-hairline bg-fill-3 px-3 py-2 type-footnote"
        onMouseEnter={() => onHold?.(true)}
        onMouseLeave={() => onHold?.(false)}
        onFocus={() => onHold?.(true)}
        onBlur={() => onHold?.(false)}
      >
        <CheckCircle2 className="size-4 text-status-feasible-fg" aria-hidden />
        <span className="min-w-0 flex-1">
          {text} · {s.subject.label}
        </span>
        {onUndo ? (
          <Button size="xs" variant="ghost" className="max-md:h-11" onClick={onUndo} data-testid="suggestion-undo">{t("common.undo")}</Button>
        ) : null}
      </motion.div>
    );
  }

  /* the reject reasons: four fixed chips, "Diğer neden" (reveals the labelled field, #116) and "Nedensiz atla" */
  const reasons = (
    <div className="flex flex-col gap-2" role="group" aria-label={t("learning.card.dismissWhy")}>
      {!phone ? <p className="type-footnote text-label-2">{t("learning.card.dismissWhy")}</p> : null}
      <div className="flex flex-wrap gap-1.5">
        {DISMISS_REASONS.map((r, i) => (
          <Chip key={r} ref={i === 0 ? firstChip : undefined} onClick={() => { if (!working) onReject(t(`learning.dismiss.${r}`)); }} aria-disabled={working || undefined} data-testid={`dismiss-${r}`}>
            {t(`learning.dismiss.${r}`)}
          </Chip>
        ))}
        <Chip onClick={() => setOtherOpen(true)} selected={otherOpen} aria-expanded={otherOpen} aria-controls={`${id}-other`} aria-disabled={working || undefined} data-testid="dismiss-other">
          {t("learning.dismiss.other")}
        </Chip>
        <Chip onClick={() => { if (!working) onReject(undefined); }} aria-disabled={working || undefined} data-testid="dismiss-skip">{t("learning.dismiss.skip")}</Chip>
      </div>
      {otherOpen ? (
        <form id={`${id}-other`} className="flex flex-col gap-1.5" onSubmit={(e) => { e.preventDefault(); if (other.trim() && !working) onReject(other.trim()); }}>
          <label htmlFor={`${id}-other-text`} className="type-footnote font-semibold">{t("learning.dismiss.other")}</label>
          <div className="flex gap-2">
            <Input id={`${id}-other-text`} ref={focusOnMount} value={other} onChange={(e) => setOther(e.target.value)} placeholder={t("learning.dismiss.otherPh")} maxLength={500} className="min-w-0 flex-1" data-testid="dismiss-other-text" />
            <Button type="submit" size="sm" variant="secondary" className="max-md:h-11" busy={working} disabled={!other.trim()} data-testid="dismiss-other-send">{t("learning.card.reject")}</Button>
          </div>
        </form>
      ) : null}
    </div>
  );

  const weightOptions = (
    <>
      {(["low", "normal"] as const).map((w) => (
        <Button key={w} type="button" variant="ghost" className={SHEET_OPTION} onClick={() => { setSheet(null); onAccept(ACCEPT_WEIGHTS[w]); }} data-testid={`weight-${w}`}>
          {t("learning.card.acceptWeight", { weight: t(`learning.weight.${w}`), n: ACCEPT_WEIGHTS[w] })}
        </Button>
      ))}
      {onAcceptPersistent ? (
        <Button type="button" variant="ghost" className={SHEET_OPTION} onClick={() => { setSheet(null); onAcceptPersistent(ACCEPT_WEIGHTS.normal); }} data-testid="suggestion-accept-persistent">
          {t("learning.card.acceptPersistent")}
        </Button>
      ) : null}
    </>
  );

  const snoozeOptions = SNOOZE.map((u) => (
    <Button key={u} type="button" variant="ghost" className={SHEET_OPTION} onClick={() => { setSheet(null); onSnooze(u); }} data-testid={`snooze-${u}`}>
      {t(`learning.snooze.${u}`)}
    </Button>
  ));

  return (
    <motion.article
      layout={layout}
      transition={springs.smooth}
      tabIndex={0}
      onKeyDown={onKey}
      aria-labelledby={`${id}-claim`}
      aria-describedby={`${id}-evidence`}
      aria-keyshortcuts={canAct ? "a d s Enter" : "Enter"}
      aria-busy={working || undefined}
      data-testid="suggestion-card"
      data-suggestion-id={s.id}
      className="flex flex-col gap-2 rounded-xl border border-dashed border-hairline-strong bg-fill-3 p-4 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus)"
    >
      <header className="flex items-center gap-2 type-footnote text-label-2">
        <Repeat2 className="size-4" aria-hidden />
        <span className="font-semibold">{t("learning.card.label")} · {kind}</span>
        <span className="ml-auto inline-flex items-center gap-1.5">
          <span className="text-label-1">{levelWord}</span>
          <ConfidenceMeter confidence={s.confidence} label={t("learning.card.meter", { level: levelWord, evidence })} />
        </span>
      </header>
      <h3 id={`${id}-claim`} className="type-headline">{s.claim[lang] || s.claim.tr}</h3>
      {s.persistent_accept ? <p className="type-footnote text-label-2" data-testid="suggestion-persistent">{t("learning.card.persistentEarlier")}</p> : null}
      {!compact ? <p className="type-footnote text-label-2">{s.if_accepted[lang] || s.if_accepted.tr}</p> : null}
      <div className="flex flex-wrap items-center gap-2 type-footnote">
        <span id={`${id}-evidence`}>
          {t("learning.card.evidence")} · {evidence}
          {s.cross_season ? ` · ${t("learning.card.crossSeason")}` : ""}
        </span>
        <Button size="xs" variant="ghost" className="max-md:h-11" aria-expanded={open} aria-controls={`${id}-list`} onClick={() => setOpen((o) => !o)} data-testid="suggestion-evidence-toggle">
          {t(open ? "learning.card.hideEvidence" : "learning.card.showEvidence")}
          <ChevronDown className={cn("transition-transform duration-(--dur-fast)", open && "rotate-180")} aria-hidden />
        </Button>
      </div>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div id={`${id}-list`} key="ev" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1, transition: reduce ? { duration: 0 } : { ...tween.fadeIn, delay: 0.06 } }} exit={{ opacity: 0, transition: reduce ? { duration: 0 } : tween.fadeOut }} className="flex flex-col gap-1 type-footnote text-label-2">
            <p>{s.explanation[lang] || s.explanation.tr}</p>
            {terms.length ? (
              <ul className="flex flex-col">
                {terms.map((x) => (
                  <li key={`${x.term_id}-${x.code}`} className="flex gap-3 tabular-nums">
                    <span className="w-24 shrink-0 font-semibold text-label-1">{x.code}</span>
                    <span>{t("learning.card.termRows", { pos: n(x.pos), total: n(x.total) })}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {s.impact.request_ids.length ? <p>{t("learning.card.impact", { n: n(s.impact.request_ids.length) })}</p> : null}
            {s.impact.covered_request_ids.length ? <p>⚠ {t("learning.card.covered", { n: n(s.impact.covered_request_ids.length) })}</p> : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
      {!canAct ? (
        <p className="type-caption text-label-3">{t("learning.card.needsEdit")}</p>
      ) : dismissing && !phone ? (
        <div className="flex flex-col gap-2">
          {reasons}
          <Button type="button" size="sm" variant="ghost" className="self-start" onClick={closeReasons} data-testid="dismiss-cancel">
            <X aria-hidden />
            {t("common.cancel")}
          </Button>
        </div>
      ) : (
        // phone: a full-width 44 px "Kabul et" row, then Reddet / Ertele side by side at 44 px (MOBILE M-02, T-R1-41)
        <div className="flex flex-wrap items-center gap-2" data-testid="suggestion-actions">
          <span className="inline-flex max-md:w-full">
            <Button size="sm" className="rounded-r-none max-md:h-11 max-md:flex-1" onClick={() => onAccept(ACCEPT_WEIGHTS.normal)} busy={working} data-testid="suggestion-accept" aria-keyshortcuts="a">
              {working ? t("busy.saving") : t("learning.card.accept", { weight: t("learning.weight.normal") })}
            </Button>
            {phone ? (
              <Button size="sm" className="rounded-l-none border-l border-white/25 px-2 max-md:h-11 max-md:w-11" aria-label={t("learning.card.weightMenu")} aria-haspopup="dialog" aria-expanded={sheet === "weight"} onClick={() => setSheet("weight")} busy={working} data-testid="suggestion-weight">
                <ChevronDown aria-hidden />
              </Button>
            ) : (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button size="sm" className="rounded-l-none border-l border-white/25 px-2 max-md:h-11 max-md:w-11" aria-label={t("learning.card.weightMenu")} busy={working} data-testid="suggestion-weight" />}>
                  <ChevronDown aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  {(["low", "normal"] as const).map((w) => (
                    <DropdownMenuItem key={w} onClick={() => onAccept(ACCEPT_WEIGHTS[w])}>
                      {t("learning.card.acceptWeight", { weight: t(`learning.weight.${w}`), n: ACCEPT_WEIGHTS[w] })}
                    </DropdownMenuItem>
                  ))}
                  {onAcceptPersistent ? (
                    <DropdownMenuItem onClick={() => onAcceptPersistent(ACCEPT_WEIGHTS.normal)} data-testid="suggestion-accept-persistent">
                      {t("learning.card.acceptPersistent")}
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </span>
          <Button size="sm" variant="ghost" className="max-md:h-11 max-md:flex-1" onClick={() => setDismissing(true)} busy={working} data-testid="suggestion-reject" aria-keyshortcuts="d" aria-haspopup={phone ? "dialog" : undefined} aria-expanded={phone ? dismissing : undefined}>
            {t("learning.card.reject")}
          </Button>
          {phone ? (
            <Button size="sm" variant="ghost" className="max-md:h-11 max-md:flex-1" aria-haspopup="dialog" aria-expanded={sheet === "snooze"} onClick={() => setSheet("snooze")} busy={working} data-testid="suggestion-snooze">
              <Clock aria-hidden />
              {t("learning.card.snooze")}
            </Button>
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button size="sm" variant="ghost" className="max-md:h-11 max-md:flex-1" busy={working} data-testid="suggestion-snooze" />}>
                <Clock aria-hidden />
                {t("learning.card.snooze")}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {SNOOZE.map((u) => (
                  <DropdownMenuItem key={u} onClick={() => onSnooze(u)}>{t(`learning.snooze.${u}`)}</DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}
      {/* phones (M-04): the three card menus are bottom sheets; nothing renders on tablets / desktops */}
      {phone && canAct ? (
        <>
          <OptionSheet open={sheet === "weight"} onClose={() => setSheet(null)} title={t("learning.weight.title")} testId="suggestion-weight-sheet">
            {weightOptions}
          </OptionSheet>
          <OptionSheet open={sheet === "snooze"} onClose={() => setSheet(null)} title={t("learning.snooze.title")} testId="suggestion-snooze-sheet">
            {snoozeOptions}
          </OptionSheet>
          <OptionSheet open={dismissing} onClose={closeReasons} title={t("learning.card.dismissWhy")} testId="suggestion-reject-sheet">
            {reasons}
          </OptionSheet>
        </>
      ) : null}
    </motion.article>
  );
}
