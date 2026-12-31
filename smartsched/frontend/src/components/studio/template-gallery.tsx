"use client";

import { ArrowLeft, Building2, Clock, DoorOpen, GraduationCap, NotebookPen, Plus, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { BusyLabel, busyProps } from "@/components/ui/busy-label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api/endpoints";
import type { Preview, RuleTemplate } from "@/lib/api/studio-schemas";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { HardnessControl } from "./hardness-control";
import { AffectedBadge } from "./rule-card";
import { FIELD_KEY, issueMessages } from "./rule-helpers";
import { defaultParams, plainSentence, programDisplay, readAppliesTo, readField, templateIssues, tokens, writeAppliesTo, writeField, type AppliesTo, type Params } from "./rule-sentence";
import { relatedPrograms } from "./chip-prefill";
import { SlotChip, SlotEditor, classSize, fitMark } from "./slot-picker";
import { Textarea } from "@/components/ui/textarea";
import { useStudio } from "./studio-context";
import { useStudioData } from "./studio-data";
import { useRuleActions } from "./use-rule-actions";
import { pairLang } from "@/lib/i18n";
import { BareButton } from "@/components/shell/bare-button";

const TOPICS = ["rooms", "times", "buildings", "programmes", "exams"] as const;
type Topic = (typeof TOPICS)[number];
const TOPIC_ICON: Record<Topic, LucideIcon> = { rooms: DoorOpen, times: Clock, buildings: Building2, programmes: GraduationCap, exams: NotebookPen };
const TOPIC_KEY: Record<Topic, MessageKey> = { rooms: "studio.topic.rooms", times: "studio.topic.times", buildings: "studio.topic.buildings", programmes: "studio.topic.programmes", exams: "studio.topic.exams" };


export interface BuilderPrefill {
  templateId?: string;
  eventIds?: number[];
  /** field values an example chip stands for (round-1 T-R1-46); merged over the template defaults */
  params?: Params;
  hardness?: "hard" | "soft";
}

/** Mobile B fix 15: the "Şablondan seç" trigger and the gallery keep their own open state, so the tap re-renders
 *  this launcher only. The state lived in RulesStep, and opening re-rendered every rule card of the step (1,854 ms
 *  on a tablet). A prefill (an example chip, a "make a rule" hand-off from the classes) opens it as before. */
export function TemplateGalleryLauncher({ children, prefill, onClosed }: { children: ReactNode; prefill?: BuilderPrefill | null; onClosed?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} data-testid="add-template">
        {children}
      </Button>
      <TemplateGallery
        open={open || Boolean(prefill)}
        prefill={prefill}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) onClosed?.();
        }}
      />
    </>
  );
}

/** (b) Pick a template: gallery (topic tabs + cards), then the builder (live sentence on top, fields below). */
export function TemplateGallery({ open, onOpenChange, prefill }: { open: boolean; onOpenChange: (v: boolean) => void; prefill?: BuilderPrefill | null }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl" data-testid="template-gallery">
        {open ? <GalleryBody prefill={prefill} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function GalleryBody({ prefill, onDone }: { prefill?: BuilderPrefill | null; onDone: () => void }) {
  const { t, locale } = useI18n();
  const { meta, kind } = useStudio();
  const [topic, setTopic] = useState<Topic>("rooms");
  const [chosen, setChosen] = useState<RuleTemplate | null>(() => (prefill?.templateId ? (meta?.templates.find((x) => x.id === prefill.templateId) ?? null) : null));

  const list = (meta?.templates ?? []).filter((x) => x.topic === topic).filter((x) => kind === "EXAM" || x.topic !== "exams");
  return (
    <>
        <DialogHeader>
          <DialogTitle>{chosen ? chosen.title[pairLang(locale)] : t("studio.add.template")}</DialogTitle>
          <DialogDescription>{chosen ? t("studio.builder.help") : t("studio.gallery.help")}</DialogDescription>
        </DialogHeader>
        {chosen ? (
          <Builder template={chosen} eventIds={prefill?.eventIds} prefill={prefill?.templateId === chosen.id ? prefill : null} onBack={() => setChosen(null)} onDone={onDone} />
        ) : (
          <div className="grid gap-4 md:grid-cols-[10rem_1fr]">
            <div role="tablist" aria-orientation="vertical" aria-label={t("studio.gallery.topics")} className="-m-1 flex gap-1 overflow-x-auto p-1 md:flex-col">
              {TOPICS.filter((x) => kind === "EXAM" || x !== "exams").map((x) => {
                const Icon = TOPIC_ICON[x];
                return (
                  <BareButton key={x} role="tab" aria-selected={topic === x} onClick={() => setTopic(x)} className={cn("flex shrink-0 items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm pointer-coarse:min-h-11", topic === x ? "bg-tint-soft font-medium text-tint-text" : "hover:bg-fill-2")}>
                    <Icon className="size-4" aria-hidden /> {t(TOPIC_KEY[x])}
                  </BareButton>
                );
              })}
            </div>
            <ul className="grid gap-2 sm:grid-cols-2" role="tabpanel">
              {list.map((tpl) => {
                const Icon = TOPIC_ICON[(tpl.topic as Topic) ?? "rooms"] ?? DoorOpen;
                return (
                  <li key={tpl.id}>
                    <BareButton onClick={() => setChosen(tpl)} className="flex h-full w-full flex-col items-start gap-1.5 rounded-lg border bg-card p-3 text-left hover:border-primary focus-visible:ring-3 focus-visible:ring-ring/50" data-testid={`template-${tpl.id}`}>
                      <span className="flex items-center gap-2 font-medium">
                        <Icon className="size-4 text-tint-text" aria-hidden /> {tpl.title[pairLang(locale)]}
                      </span>
                      <span className="text-xs text-label-2">{tpl.sentence[pairLang(locale)].replace(/[[\]]/g, "").replace(/\{(\w+)\}/g, "…")}</span>
                      <span className="type-caption text-label-2">{tpl.default_hardness === "hard" ? t("studio.rule.must") : t("studio.rule.try")}</span>
                    </BareButton>
                  </li>
                );
              })}
              {list.length === 0 ? <li className="text-sm text-label-2">{t("studio.gallery.empty")}</li> : null}
            </ul>
          </div>
        )}
    </>
  );
}

function Builder({ template, eventIds, prefill, onBack, onDone }: { template: RuleTemplate; eventIds?: number[]; prefill?: BuilderPrefill | null; onBack: () => void; onDone: () => void }) {
  const { t, n, locale } = useI18n();
  const { sentence, meta, termId, kind, advanced, isAdmin, store } = useStudio();
  const { classes, rooms } = useStudioData();
  const actions = useRuleActions();
  const [reason, setReason] = useState("");
  const [params, setParams] = useState<Params>(() => {
    const base = { ...defaultParams(template), ...(prefill?.params ?? {}) };
    const applies = template.fields.find((f) => f.type === "applies_to" || f.type === "courses");
    if (eventIds?.length && applies) return writeField(applies, base, applies.type === "courses" ? eventIds : { mode: "classes", event_ids: eventIds }, sentence);
    return base;
  });
  const [hardness, setHardness] = useState<"hard" | "soft">(prefill?.hardness && template.allowed_hardness.includes(prefill.hardness) ? prefill.hardness : template.default_hardness);
  const [weight, setWeight] = useState(template.default_weight);
  const [previewed, setPreviewed] = useState<{ key: string; data: Preview | null } | null>(null);
  const [saving, setSaving] = useState(false);

  const toks = useMemo(() => tokens(template, params, sentence, { showEmptyOptional: true }), [template, params, sentence]);
  const issues = templateIssues(template, params, sentence);
  const problems = issueMessages(issues, t, (v) => n(v));
  const paramsKey = JSON.stringify(params);
  const previewKey = `${paramsKey}|${hardness}`;
  const loading = previewed?.key !== previewKey;
  const preview = previewed?.data ?? null;

  useEffect(() => {
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      api.studio
        .preview({ term_id: termId, kind: template.kind, params: JSON.parse(paramsKey) as Params, hardness, draft_kind: kind }, ctrl.signal)
        .then((p) => setPreviewed({ key: `${paramsKey}|${hardness}`, data: p }))
        .catch(() => !ctrl.signal.aborted && setPreviewed({ key: `${paramsKey}|${hardness}`, data: null }));
    }, 400);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [paramsKey, hardness, template.kind, termId, kind]);

  const set = (name: string, v: unknown) => {
    const f = template.fields.find((x) => x.name === name);
    if (f) setParams((p) => writeField(f, p, v, sentence));
  };
  const appliesField = template.fields.find((f) => f.type === "applies_to");
  const who: AppliesTo = appliesField ? readAppliesTo(params) : { mode: "all" };
  // capacity of a hard room pin (round-2 T-R2-30, R2-M-12): the classes the template names and the rooms it pins
  const coursesField = template.fields.find((f) => f.type === "courses");
  const roomsField = template.fields.find((f) => f.type === "rooms" || f.type === "room");
  const classIds = coursesField ? (readField(coursesField, params, sentence) as unknown[] | null | undefined ?? []).map(Number).filter(Number.isFinite) : eventIds ?? [];
  const pinSize = classSize(classes, classIds);
  const pinnedRoomIds = roomsField ? [readField(roomsField, params, sentence)].flat().map(Number).filter(Number.isFinite) : [];
  const tooSmall = hardness === "hard" && template.kind === "room_pin" ? pinnedRoomIds.map((id) => rooms.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => !!r && fitMark(pinSize, r.capacity, "tr") !== null) : [];
  const needsReason = tooSmall.length > 0 && isAdmin && reason.trim().length < 3;
  // programmes with classes in this term when the class list is in (the 146-programme catalogue otherwise)
  const inTerm = useMemo(() => (classes?.length ? sentence.programs.filter((p) => classes.some((c) => c.program_name === p)) : sentence.programs), [classes, sentence.programs]);
  const related = who.mode === "programs" ? relatedPrograms(who.programs.map((p) => programDisplay(p, sentence)), inTerm) : [];
  const addProgram = (p: string) => {
    if (who.mode !== "programs") return;
    setParams((prev) => writeAppliesTo(prev, { ...who, programs: [...who.programs.map((x) => programDisplay(x, sentence)), p] }));
  };

  const add = async () => {
    if (issues.length) return;
    setSaving(true);
    // the Kurallar counter counts the add now, not when the refetch lands (#73)
    const pendingKey = `tpl-${Date.now()}`;
    store.getState().addPending({ key: pendingKey, hardness });
    try {
      // the rule came from a template, so the list says "Şablon", not "Yönetici" (round-1 R1-S-08): `_source_ref` is
      // the metadata param the backend keeps out of the solver and returns as the rule's `source_ref`
      const id = await actions.create({ kind: template.kind, params: { ...params, _source_ref: { via: "template", template: template.id } }, hardness, weight, nl_text: plainSentence(tokens(template, params, sentence)), source: "ADMIN", reason: tooSmall.length && isAdmin ? reason.trim() : undefined }, undefined, { wait: false });
      store.getState().setPendingId(pendingKey, id);
      actions.undoToast(t("studio.builder.added"));
      onDone();
    } catch (e) {
      store.getState().removePending(pendingKey);
      throw e;
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="rule-builder">
      <div className="rounded-lg border bg-fill-3 p-3">
        <p className="text-xs font-medium text-label-2">{t("studio.builder.preview")}</p>
        <p className="mt-1 text-base leading-relaxed">
          {toks.map((tok, i) => (tok.kind === "text" ? <span key={i}>{tok.text}</span> : <SlotChip key={`${tok.slot.name}-${i}`} slot={tok.slot} onChange={(v) => set(tok.slot.name, v)} />))}
        </p>
        {/* one reach count per template, from one preview (count and percentage in the same badge); the rule cards
            behind the modal carry their own `affected-count`, so this one is wrapped for readers and tests (#73) */}
        <div className="mt-2" data-testid="builder-reach">
          <AffectedBadge affected={{ count: preview?.affected_count ?? null, loading, percent: preview?.percent ?? null, targeted: preview?.targeted }} />
          {preview && preview.targeted && preview.affected_count === 0 ? <p className="mt-1 text-xs text-status-warning-fg">{t("studio.rule.matchesNone")}</p> : null}
          {who.mode === "programs" && who.programs.length ? (
            // the reach line names every programme the rule reaches (round-1 R1-S-08: "lists both programmes")
            <p className="mt-1 text-xs text-label-2" data-testid="builder-programmes">
              {t("studio.builder.reaches", { list: who.programs.map((p) => programDisplay(p, sentence)).join(", "), year: who.year ? ` · ${sentence.words.year(who.year)}` : "" })}
            </p>
          ) : null}
          {related.length ? (
            // programmes with a similar name (the nursing master's programmes): the planner decides whether the rule reaches them too
            <div className="mt-2 flex flex-col gap-1.5" data-testid="related-programmes">
              <p className="text-xs text-label-2">{t("studio.builder.related", { n: related.length })}</p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("studio.builder.relatedLabel")}>
                {related.map((p) => (
                  <BareButton key={p} onClick={() => addProgram(p)} className="rounded-full border bg-background px-2.5 py-1 text-xs hover:bg-fill-2 pointer-coarse:min-h-11">
                    + {p}
                  </BareButton>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {template.fields
          .filter((f) => advanced || !f.advanced)
          .map((f) => (
            <div key={f.name} className="grid gap-1.5">
              <span className="text-sm font-medium">
                {t(FIELD_KEY[f.name] ?? "studio.slot.value")} {f.required || f.type === "applies_to_others" ? <span className="text-xs font-normal text-label-2">{t("studio.builder.required")}</span> : <span className="text-xs font-normal text-label-2">{t("studio.builder.optional")}</span>}
              </span>
              <SlotEditor field={f} value={readField(f, params, sentence)} onChange={(v) => set(f.name, v)} context={{ classIds }} />
            </div>
          ))}
      </div>
      {tooSmall.length ? (
        // the pin guard refuses a hard pin the class does not fit; an administrator keeps it with a written reason
        // (`capacity_override`, listed on the run), a planner picks another room (round-2 T-R2-30, R2-M-12)
        <div id="builder-too-small" className="grid gap-1.5 rounded-xl bg-status-warning px-3 py-2" data-testid="builder-too-small">
          <p className="type-callout font-medium text-status-warning-fg">
            {locale === "tr"
              ? `${tooSmall.map((r) => `${r.display_name} (${r.capacity})`).join(", ")} ${n(pinSize ?? 0)} öğrenciye sığmaz.${isAdmin ? " Yönetici olarak gerekçeyle yine de sabitleyebilirsiniz; gerekçe çalıştırma raporunda listelenir." : " Yalnız bir yönetici gerekçeyle sabitleyebilir; başka bir derslik seçin."}`
              : `${tooSmall.map((r) => `${r.display_name} (${r.capacity})`).join(", ")} cannot seat ${n(pinSize ?? 0)} students.${isAdmin ? " As an administrator you may pin anyway with a reason; it is listed in the run report." : " Only an administrator may pin with a reason; pick another room."}`}
          </p>
          {isAdmin ? (
            <>
              <label htmlFor="builder-reason" className="type-footnote font-semibold text-label-1">{locale === "tr" ? "Gerekçe (zorunlu)" : "Reason (required)"}</label>
              <Textarea id="builder-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("calendar.move.forcePlaceholder")} data-testid="builder-reason" />
            </>
          ) : null}
        </div>
      ) : null}
      {template.note ? <p className="rounded-md bg-fill-2/60 px-2.5 py-1.5 text-xs text-label-2">{template.note[pairLang(locale)]}</p> : null}
      <HardnessControl hardness={hardness} weight={weight} allowed={template.allowed_hardness} onHardness={setHardness} onWeight={setWeight} scale={meta?.weight_scale} advanced={advanced} idPrefix="builder" />
      {problems.length ? (
        <ul id="builder-issues" className="space-y-0.5 text-xs text-status-warning-fg" data-testid="builder-issues" aria-live="polite">
          {problems.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft aria-hidden /> {t("studio.builder.back")}
        </Button>
        <Button onClick={() => void add()} {...busyProps(saving, issues.length > 0 || needsReason || (tooSmall.length > 0 && !isAdmin))} aria-describedby={problems.length ? "builder-issues" : tooSmall.length ? "builder-too-small" : undefined} data-testid="builder-add">
          <BusyLabel busy={saving} label={t("studio.tray.accepting")} icon={<Plus aria-hidden />}>{" "}{t("studio.builder.add")}</BusyLabel>
        </Button>
      </div>
    </div>
  );
}
