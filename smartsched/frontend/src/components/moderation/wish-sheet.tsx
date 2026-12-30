"use client";
/**
 * "Tercih ekle" (P19-T2, F-05 S03; owner: academicians add their own wishes, coordinators moderate them, nothing
 * is ever applied by itself): a side sheet on desktop and a bottom sheet on phones. Pick the classes you teach,
 * the kind (derslik / bina / zaman aralığı) and its fields, an optional note. Rooms come from a searchable picker
 * grouped by building with the capacity (`GET /moderation/me/rooms`); a typed code is still accepted. Before
 * sending, the server previews the wish (`?dry_run=1`, debounced, same body): the summary shows its own
 * `items[].text` and `effective` (a local sentence only while it loads) and a refusal reads like the real one.
 * Every server refusal reads as TR/EN text, and `fixed_by_department` explains that the department form fixes the
 * time. `POST /moderation/me/preferences` stores it switched off until a coordinator accepts it (ranked below the
 * department's request).
 */
import { CheckCircle2, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { BusyGlyph, busyProps } from "@/components/ui/busy-label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import type { Matching } from "@/lib/api/moderation";
import { useSubmitWish, useWishPreview, useWishRooms, wishError, WISH_KINDS, type SubmitOut, type WishIn, type WishKind } from "@/lib/api/teacher-preferences";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { focusWhenSettled } from "@/lib/focus-when-settled";
import { PERIODS, dayName } from "@/lib/time";
import { cn } from "@/lib/utils";
import { pairText, requestedText } from "./moderation-model";
import { usePhone } from "./use-media";
import { MAX_ROOMS, NOTE_MAX, buildingCode, classLabel, classOrder, buildingOf, buildingsOf, emptyWish, fitsJoint, fixedClasses, formIssues, groupRooms, isKnownError, jointClasses, listedRoom, previewBody, roomCode, wishBody, wishSentence, type FormIssue, type WishForm } from "./wish-model";

/** 44 px rows and controls on touch (MOBILE.md M-02) */
const ROW = "flex min-h-11 items-start gap-3 rounded-md px-2 py-2 md:min-h-9 md:py-1.5 hover:bg-fill-3";
const WEEKDAYS = [1, 2, 3, 4, 5, 6] as const;
/** the preview asks the server once the form has been still for this long */
const PREVIEW_MS = 400;

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return v;
}

/** focus a node the moment it mounts (a callback ref: no effect, no timer) */
const focusOnMount = (el: HTMLElement | null) => el?.focus({ preventScroll: false });

/** "This preference was already sent…" and "this preference was already sent" are the same sentence (FLT R5 #118) */
export function sameSentence(a: string, b: string, lang: "tr" | "en"): boolean {
  const fold = (s: string) => s.toLocaleLowerCase(lang === "tr" ? "tr-TR" : "en").replace(/[\s.,;:!?…'"“”‘’()]+/g, " ").trim();
  return fold(a) === fold(b);
}

/** a refusal as the sheet reads it: our own sentence for a known code, plus the server's only when it says more */
function useRefusalText() {
  const { t, locale } = useI18n();
  const lang = locale === "tr" ? "tr" : "en";
  return (e: unknown): { code: string; text: string; detail: string | null } => {
    const err = wishError(e);
    if (!err) return { code: "generic", text: t("moderation.wish.err.generic"), detail: e instanceof Error ? e.message : null };
    const own = isKnownError(err.code) ? t(`moderation.wish.err.${err.code}` as MessageKey) : t("moderation.wish.err.generic");
    const server = (lang === "tr" ? err.message_tr : err.message) || null;
    // the server's text is a detail only when it adds something: never a case / punctuation variant of our own sentence
    return { code: err.code, text: own, detail: server && !sameSentence(server, own, lang) ? server : null };
  };
}

export function WishSheet({ open, onOpenChange, classes, initial, department = false }: { open: boolean; onOpenChange: (v: boolean) => void; classes: readonly Matching[]; initial: readonly number[]; /** a secretary proposes for the department's classes */ department?: boolean }) {
  const phone = usePhone();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={phone ? "bottom" : "right"} className="gap-4 overflow-y-auto p-5 sm:max-w-lg md:p-6" data-testid="wish-sheet" data-variant={phone ? "sheet" : "side"}>
        {/* a fresh form each time the sheet opens on a row (the row's class preselected) */}
        {open ? <WishFormBody key={initial.join(",")} classes={classes} initial={initial} department={department} onClose={() => onOpenChange(false)} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function WishFormBody({ classes, initial, department, onClose }: { classes: readonly Matching[]; initial: readonly number[]; department: boolean; onClose: () => void }) {
  const { t, locale, n } = useI18n();
  const lang = locale === "tr" ? "tr" : "en";
  const [form, setForm] = useState<WishForm>(() => emptyWish(initial));
  const [roomQ, setRoomQ] = useState("");
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState<{ code: string; text: string; detail: string | null } | null>(null);
  const [sent, setSent] = useState<SubmitOut | null>(null);
  const submit = useSubmitWish();
  const refusal = useRefusalText();
  const ids = useId();
  // FLT R5 #115: a refused send moves the focus to the refusal (the send button kept it while busy; the alert is the answer)
  const errorRef = useRef<HTMLDivElement>(null);
  // the bookable rooms a wish may name (403 not_linked or any error: the typed-code path stays)
  const rooms = useWishRooms();
  const roomList = useMemo(() => rooms.data?.items ?? [], [rooms.data]);
  const byId = useMemo(() => new Map(roomList.map((r) => [r.id, r])), [roomList]);
  // the buildings of the listed rooms plus those of the classes' own rooms (asked, definitive, assigned)
  const buildings = useMemo(() => {
    const own = classes.flatMap((m) => [...m.requested.rooms, ...m.definitive.rooms, ...(m.assigned?.rooms ?? [])]).map((code) => ({ code }));
    const listed = [...new Set(roomList.map((r) => r.building).filter((b): b is string => !!b && /^[A-ZÇĞİÖŞÜ]$/.test(b)))];
    return [...new Set([...listed, ...buildingsOf(own)])].sort((a, b) => a.localeCompare(b, "tr"));
  }, [roomList, classes]);
  const [buildingQ, setBuildingQ] = useState("");

  const set = (patch: Partial<WishForm>) => {
    setServerError(null);
    setForm((f) => ({ ...f, ...patch }));
  };
  const selected = classes.filter((m) => form.requestIds.includes(m.request_id));
  const joint = jointClasses(selected);
  const labels = classOrder(selected.map((m) => classLabel(m.label)));
  const fixed = fixedClasses(classes, form.requestIds);
  const allFixed = selected.length > 0 && fixed.length === selected.length;
  const issues = formIssues(form);
  const roomNames = [...form.roomIds.map((id) => byId.get(id)?.name || byId.get(id)?.code || `#${id}`), ...form.roomCodes];
  const roomCount = form.roomIds.length + form.roomCodes.length;
  const picker = useMemo(() => groupRooms(roomList, roomQ), [roomList, roomQ]);
  // a code typed as the lists write it ("c301" → C 301): a listed room is picked by its id; any other code is sent
  // as typed (the server checks it: unknown_room)
  const typed = roomCode(roomQ);
  const typedListed = listedRoom(roomList, typed);
  const canPickTyped = !!typedListed && !form.roomIds.includes(typedListed.id) && roomCount < MAX_ROOMS;
  const canAddTyped = !!typed && !typedListed && !form.roomCodes.includes(typed) && roomCount < MAX_ROOMS;
  const takeTyped = () => {
    if (canPickTyped) set({ roomIds: [...form.roomIds, typedListed!.id] });
    else if (canAddTyped) set({ roomCodes: [...form.roomCodes, typed!] });
    else return;
    setRoomQ("");
  };
  const typedBuilding = buildingCode(buildingQ);

  // T-R1-16 (R1-A-14, R1-S-32): a send that cannot succeed is not offered: no class ticked, or a time wish on
  // classes whose time the department fixed (the server would answer 422; it is not even asked)
  const localBlock: string | null = !selected.length ? t("moderation.wish.issue.noClasses") : form.kind === "day_window" && allFixed ? t("moderation.wish.fixedAll") : null;
  // the server's preview of exactly this body, once the form has been still for a moment
  const body = selected.length && !localBlock ? previewBody(form) : null;
  const bodyKey = body ? JSON.stringify(body) : null;
  const askedKey = useDebounced(bodyKey, PREVIEW_MS);
  const current = askedKey !== null && askedKey === bodyKey;
  // #140: only the form on screen is asked about: never a sent wish (behind the receipt, or in the moment "Bir tercih
  // daha" clears the form), whose dry run is a refusal by then
  const preview = useWishPreview(current && !sent ? (JSON.parse(askedKey) as WishIn) : null);
  const server = current && preview.data ? preview.data : null;
  const previewRefusal = current && preview.isError ? refusal(preview.error) : null;
  // the send waits for a preview that would refuse it (the preview's own words say why, above)
  const blocked = localBlock ?? (previewRefusal ? t("moderation.wish.blockedPreview") : null);

  // the note's own error stands under the note (round 16: it was one screen away, behind the footer)
  const noteLong = tried && issues.includes("noteLong");
  const listed = issues.filter((i) => i !== "noteLong");
  const issueText = (i: FormIssue) => t(`moderation.wish.issue.${i}` as MessageKey, { n: i === "tooManyRooms" ? MAX_ROOMS : NOTE_MAX });

  const send = async () => {
    setTried(true);
    setServerError(null);
    if (issues.length || blocked) return;
    try {
      const out = await submit.mutateAsync(wishBody(form));
      setSent(out);
      toast.success(t("moderation.wish.sentToast"));
    } catch (e) {
      setServerError(refusal(e));
      focusWhenSettled(() => errorRef.current);
    }
  };

  if (sent) {
    return (
      <>
        <SheetHeader className="p-0">
          <SheetTitle>{t("moderation.wish.sentTitle")}</SheetTitle>
          <SheetDescription>{pairText(sent.effective, lang)}</SheetDescription>
        </SheetHeader>
        {/* T-R1-12 (R1-A-15): the receipt takes the focus once shown (the pressed button is gone) */}
        <div ref={focusOnMount} tabIndex={-1} className="flex flex-col gap-2 rounded-lg outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus)" role="status" data-testid="wish-sent">
          {sent.items.map((it) => (
            <p key={it.id} className="flex items-start gap-2 rounded-lg bg-fill-3 px-3 py-2 type-callout">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-status-feasible-fg" aria-hidden />
              <span>
                {pairText(it.text, lang)}
                <span className="block type-footnote text-label-2">{t("moderation.wish.status.pending")} · {t("moderation.wish.rank")}</span>
              </span>
            </p>
          ))}
        </div>
        <SheetFooter className="flex-col-reverse gap-2 p-0 sm:flex-row sm:justify-end max-md:[&_button]:w-full">
          <Button variant="ghost" className="max-md:h-11" onClick={() => (setSent(null), setForm(emptyWish(form.requestIds)), setTried(false))} data-testid="wish-another">{t("moderation.wish.anotherOne")}</Button>
          <Button className="max-md:h-11" onClick={onClose} data-testid="wish-done">{t("moderation.wish.done")}</Button>
        </SheetFooter>
      </>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      aria-labelledby={`${ids}-title`}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <SheetHeader className="p-0">
        <SheetTitle id={`${ids}-title`}>{t("moderation.wish.title")}</SheetTitle>
        <SheetDescription>{t("moderation.wish.lead")}</SheetDescription>
      </SheetHeader>

      {/* 1 · classes */}
      <fieldset className="flex flex-col gap-1" aria-describedby={`${ids}-classes-hint`}>
        <legend className="flex w-full items-center gap-2 type-headline">
          <span className="min-w-0 flex-1">{t("moderation.wish.classes")}</span>
          <span className="type-footnote font-normal text-label-2">{t("moderation.wish.classesCount", { n: n(selected.length) })}</span>
        </legend>
        <p id={`${ids}-classes-hint`} className="type-footnote text-label-2">{t(department ? "moderation.wish.classesHintDept" : "moderation.wish.classesHint")}</p>
        <div className="flex flex-wrap gap-2 py-1">
          <Button type="button" size="sm" variant="outline" className="max-md:h-11" onClick={() => set({ requestIds: classes.map((m) => m.request_id) })}>{t("moderation.wish.selectAll")}</Button>
          {form.requestIds.length ? <Button type="button" size="sm" variant="ghost" className="max-md:h-11" onClick={() => set({ requestIds: [] })}>{t("moderation.wish.clear")}</Button> : null}
        </div>
        <ul className="flex max-h-64 flex-col overflow-y-auto rounded-lg bg-fill-3 p-1" data-testid="wish-classes">
          {classes.map((m) => {
            const id = `${ids}-c${m.request_id}`;
            const on = form.requestIds.includes(m.request_id);
            return (
              <li key={m.request_id}>
                <label htmlFor={id} className={ROW} data-testid="wish-class">
                  <Checkbox id={id} className="mt-0.5" checked={on} onCheckedChange={(v) => set({ requestIds: v === true ? [...form.requestIds, m.request_id] : form.requestIds.filter((x) => x !== m.request_id) })} />
                  <span className="min-w-0 flex-1 type-callout">
                    <span className="font-semibold">{classLabel(m.label)}</span>
                    <span className="block type-footnote text-label-2">
                      {requestedText(m, lang)}
                      {m.requested.start_period !== null ? ` · ${t("moderation.wish.fixedTag")}` : ""}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>

      {/* 2 · kind */}
      <div className="flex flex-col gap-1.5">
        <span id={`${ids}-kind`} className="type-headline">{t("moderation.wish.kind")}</span>
        <SegmentedControl<WishKind>
          aria-labelledby={`${ids}-kind`}
          semantics="radiogroup"
          fill
          collapse={false}
          // 44 px segments on touch (MOBILE.md M-02): the track grows instead of insetting the segments
          className="pointer-coarse:[&_[role=radiogroup]]:h-auto pointer-coarse:[&_[role=radio]]:min-h-12"
          value={form.kind}
          onValueChange={(k) => set({ kind: k })}
          options={WISH_KINDS.map((k) => ({ value: k, label: t(`moderation.wish.kinds.${k}`), testId: `wish-kind-${k}` }))}
          data-testid="wish-kind"
        />
      </div>

      {/* 3 · the fields of the kind */}
      {form.kind === "room_preference" ? (
        <div className="flex flex-col gap-1.5" data-testid="wish-rooms">
          <label htmlFor={`${ids}-room-q`} className="type-headline">{t("moderation.wish.rooms", { n: MAX_ROOMS })}</label>
          {roomCount ? (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("moderation.wish.roomsPicked", { n: n(roomCount) })} data-testid="wish-rooms-picked">
              {form.roomIds.map((id, i) => (
                <Chip key={id} size="sm" className="pointer-coarse:h-9" removeLabel={t("moderation.wish.removeRoom", { room: roomNames[i] ?? "" })} onRemove={() => set({ roomIds: form.roomIds.filter((x) => x !== id) })}>
                  {roomNames[i]}
                </Chip>
              ))}
              {form.roomCodes.map((code) => (
                <Chip key={code} size="sm" className="pointer-coarse:h-9" removeLabel={t("moderation.wish.removeRoom", { room: code })} onRemove={() => set({ roomCodes: form.roomCodes.filter((x) => x !== code) })}>
                  {code}
                </Chip>
              ))}
            </div>
          ) : null}
          {joint.map((j) => (
            <p key={j.label} className="type-footnote text-label-2" data-testid="wish-joint">
              {t(j.complete ? "moderation.wish.joint" : "moderation.wish.jointAtLeast", { label: j.label, n: n(j.students) })}
            </p>
          ))}
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-label-3" aria-hidden />
            <Input id={`${ids}-room-q`} type="search" value={roomQ} onChange={(e) => setRoomQ(e.target.value)} onKeyDown={(e) => {
              // Enter takes a typed code (a listed room by its id); it never sends the form from the search box
              if (e.key !== "Enter") return;
              e.preventDefault();
              takeTyped();
            }} placeholder={t("moderation.wish.roomsPh")} className="pl-8" aria-controls={`${ids}-room-list`} data-testid="wish-room-search" />
          </div>
          {canAddTyped ? (
            <Button type="button" size="sm" variant="secondary" className="self-start max-md:h-11" onClick={takeTyped} data-testid="wish-room-add-code">
              {t("moderation.wish.addCode", { code: typed! })}
            </Button>
          ) : null}
          {rooms.isLoading ? (
            <p className="type-footnote text-label-2" role="status">{t("moderation.wish.roomsLoading")}</p>
          ) : roomList.length === 0 ? (
            <p className="type-footnote text-label-2" data-testid="wish-rooms-typed-hint">{t("moderation.wish.typeCodeHint")}</p>
          ) : picker.total === 0 ? (
            <p className="type-footnote text-label-2" data-testid="wish-rooms-none">{t("moderation.wish.roomsNone")}</p>
          ) : (
            <div id={`${ids}-room-list`} className="flex max-h-72 flex-col gap-1 overflow-y-auto rounded-lg bg-fill-3 p-1" role="group" aria-label={t("moderation.wish.rooms", { n: MAX_ROOMS })} data-testid="wish-room-list">
              {picker.groups.map((g) => {
                const head = `${ids}-b${g.building}`;
                return (
                  <section key={g.building} aria-labelledby={head} data-testid="wish-room-group" data-building={g.building}>
                    <h4 id={head} className="px-2 pt-1.5 pb-0.5 type-footnote font-semibold text-label-2">
                      {t("moderation.wish.roomGroup", { name: g.name || t("moderation.wish.building", { b: g.building }), n: n(g.rooms.length) })}
                    </h4>
                    <ul className="flex flex-col">
                      {g.rooms.map((r) => {
                        const id = `${ids}-r${r.id}`;
                        const on = form.roomIds.includes(r.id);
                        const full = !on && roomCount >= MAX_ROOMS;
                        const fits = fitsJoint(r.capacity, joint);
                        return (
                          <li key={r.id}>
                            <label htmlFor={id} className={cn(ROW, "items-center", full && "opacity-60")} data-testid="wish-room" data-code={r.code}>
                              <Checkbox id={id} checked={on} disabled={full} onCheckedChange={(v) => set({ roomIds: v === true ? [...form.roomIds, r.id] : form.roomIds.filter((x) => x !== r.id) })} />
                              <span className="min-w-0 flex-1 type-callout">
                                {r.name || r.code}
                                {r.tags.length ? <span className="ml-1.5 type-caption text-label-3">{r.tags.join(" · ")}</span> : null}
                              </span>
                              {r.capacity ? (
                                <span className="shrink-0 text-right type-footnote text-label-2 tnum">
                                  {t("moderation.wish.seats", { n: n(r.capacity) })}
                                  {fits === null ? null : (
                                    <span className={cn("block", fits ? "text-status-feasible-fg" : "text-status-warning-fg")} data-testid="wish-room-fit" data-fits={fits}>
                                      {t(fits ? "moderation.wish.jointFits" : "moderation.wish.jointTooSmall")}
                                    </span>
                                  )}
                                </span>
                              ) : null}
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
              {picker.hidden > 0 ? <p className="px-2 py-1.5 type-footnote text-label-2">{t("moderation.wish.roomsMore", { n: n(picker.hidden) })}</p> : null}
            </div>
          )}
        </div>
      ) : form.kind === "building_preference" ? (
        <fieldset className="flex flex-col gap-1.5" data-testid="wish-buildings">
          <legend className="type-headline">{t("moderation.wish.buildings")}</legend>
          <div className="flex flex-wrap gap-2 pt-1">
            {buildings.map((b) => (
              <Chip key={b} className="pointer-coarse:h-11 pointer-coarse:px-4" selected={form.buildings.includes(b)} onSelectedChange={(on) => set({ buildings: on ? [...form.buildings, b] : form.buildings.filter((x) => x !== b) })} data-testid={`wish-building-${b}`}>
                {t("moderation.wish.building", { b })}
                <span className="sr-only"> ({n(roomList.filter((r) => (r.building || buildingOf(r.code)) === b).length)})</span>
              </Chip>
            ))}
            {form.buildings.filter((b) => !buildings.includes(b)).map((b) => (
              <Chip key={b} className="pointer-coarse:h-11 pointer-coarse:px-4" selected onSelectedChange={() => set({ buildings: form.buildings.filter((x) => x !== b) })}>
                {t("moderation.wish.building", { b })}
              </Chip>
            ))}
          </div>
          <div className="flex items-end gap-2 pt-1">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <label htmlFor={`${ids}-bq`} className="type-footnote text-label-2">{t("moderation.wish.otherBuilding")}</label>
              <Input
                id={`${ids}-bq`}
                value={buildingQ}
                onChange={(e) => setBuildingQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (typedBuilding && !form.buildings.includes(typedBuilding)) set({ buildings: [...form.buildings, typedBuilding] });
                    setBuildingQ("");
                  }
                }}
                placeholder={t("moderation.wish.otherBuildingPh")}
                className="max-w-40"
                data-testid="wish-building-input"
              />
            </div>
            <Button type="button" variant="secondary" className="max-md:h-11" disabled={!typedBuilding || form.buildings.includes(typedBuilding)} onClick={() => (typedBuilding && set({ buildings: [...form.buildings, typedBuilding] }), setBuildingQ(""))} data-testid="wish-building-add">
              {t("moderation.wish.addBuilding")}
            </Button>
          </div>
          {buildingQ.trim() && !typedBuilding ? <p className="type-footnote text-status-warning-fg">{t("moderation.wish.badBuilding")}</p> : null}
        </fieldset>
      ) : (
        <div className="flex flex-col gap-3" data-testid="wish-window">
          {fixed.length ? (
            <Alert tone="warning" data-testid="wish-fixed">
              {allFixed ? t("moderation.wish.fixedAll") : t("moderation.wish.fixedSome", { labels: fixed.map((m) => m.label).slice(0, 3).join(", ") + (fixed.length > 3 ? " …" : "") })}
            </Alert>
          ) : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(["earliest", "latest"] as const).map((k) => (
              <div key={k} className="flex flex-col gap-1">
                <label htmlFor={`${ids}-${k}`} className="type-footnote font-semibold text-label-2">{t(`moderation.wish.${k}`)}</label>
                <NativeSelect id={`${ids}-${k}`} value={form[k] === null ? "" : String(form[k])} onChange={(e) => set({ [k]: e.target.value ? Number(e.target.value) : null })} data-testid={`wish-${k}`}>
                  <option value="">{t("moderation.wish.any")}</option>
                  {PERIODS.map((p) => (
                    <option key={p.index} value={p.index}>{`P${p.index} · ${k === "earliest" ? p.start : p.end}`}</option>
                  ))}
                </NativeSelect>
              </div>
            ))}
          </div>
          <fieldset className="flex flex-col gap-1">
            <legend className="type-footnote font-semibold text-label-2">{t("moderation.wish.days")}</legend>
            <div className="flex flex-wrap gap-2 pt-1">
              {WEEKDAYS.map((d) => (
                <Chip key={d} className="pointer-coarse:h-11 pointer-coarse:px-4" selected={form.days.includes(d)} onSelectedChange={(on) => set({ days: on ? [...form.days, d] : form.days.filter((x) => x !== d) })}>
                  {dayName(d, locale, "short")}
                </Chip>
              ))}
            </div>
            <p className="type-footnote text-label-2">{t("moderation.wish.daysHint")}</p>
          </fieldset>
        </div>
      )}

      {/* 4 · note */}
      <div className="flex flex-col gap-1">
        <label htmlFor={`${ids}-note`} className="type-headline">{t("moderation.wish.note")}</label>
        <Textarea id={`${ids}-note`} rows={2} value={form.note} maxLength={NOTE_MAX + 50} onChange={(e) => set({ note: e.target.value })} placeholder={t("moderation.wish.notePh")} aria-invalid={noteLong || undefined} aria-describedby={noteLong ? `${ids}-note-error ${ids}-note-count` : `${ids}-note-count`} data-testid="wish-note" />
        {noteLong ? <p id={`${ids}-note-error`} role="alert" className="type-footnote text-status-infeasible-fg" data-testid="wish-note-error">{issueText("noteLong")}</p> : null}
        <span id={`${ids}-note-count`} className={cn("self-end type-caption", form.note.trim().length > NOTE_MAX ? "text-status-infeasible-fg" : "text-label-3")}>{t("moderation.wish.noteCount", { n: n(form.note.trim().length), max: n(NOTE_MAX) })}</span>
      </div>

      {/* 5 · what the coordinator will read, before sending: the server's own preview (`?dry_run=1`) */}
      <section
        className="flex flex-col gap-1 rounded-lg bg-tint-soft px-3 py-2"
        aria-labelledby={`${ids}-sum`}
        aria-busy={(body !== null && !server && !previewRefusal) || undefined}
        data-testid="wish-summary"
        data-source={server ? "server" : body ? "local" : "none"}
      >
        <h3 id={`${ids}-sum`} className="type-footnote font-semibold text-label-2">{t("moderation.wish.summary")}</h3>
        {!body ? (
          <p className="type-callout text-label-2">{labels.length ? t("moderation.wish.summaryPending") : "—"}</p>
        ) : previewRefusal ? (
          <div className="flex flex-col gap-0.5" role="alert" data-testid="wish-preview-error">
            <p className="type-footnote font-semibold text-status-warning-fg">{t("moderation.wish.previewRefused")}</p>
            <p className="type-callout" data-code={previewRefusal.code}>{previewRefusal.text}</p>
            {previewRefusal.detail ? <p className="type-footnote text-label-2">{previewRefusal.detail}</p> : null}
          </div>
        ) : server ? (
          <>
            {server.items.map((it, i) => (
              <p key={i} className="type-callout" data-testid="wish-summary-item">{pairText(it.text, lang)}</p>
            ))}
            <p className="type-footnote text-label-2">{t("moderation.wish.rank")}</p>
            <p className="type-footnote text-label-2" data-testid="wish-effective">{pairText(server.effective, lang)}</p>
          </>
        ) : (
          <>
            {/* a fallback only while the server's preview is on its way */}
            <p className="type-callout">{wishSentence(form, labels, roomNames, lang)}</p>
            <p className="flex items-center gap-1.5 type-footnote text-label-2" role="status">
              <BusyGlyph className="size-3.5" />
              {t("moderation.wish.previewChecking")}
            </p>
          </>
        )}
      </section>

      {tried && listed.length ? (
        <Alert tone="error" data-testid="wish-issues">
          <ul className="flex flex-col">
            {listed.map((i) => <li key={i}>{issueText(i)}</li>)}
          </ul>
        </Alert>
      ) : null}
      {serverError ? (
        <div ref={errorRef} tabIndex={-1} className="rounded-lg outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus)" data-testid="wish-error">
          <Alert tone={serverError.code === "fixed_by_department" || serverError.code === "already_requested" ? "warning" : "error"} live="assertive">
            <span data-code={serverError.code}>{serverError.text}</span>
            {serverError.detail ? <span className="block type-footnote opacity-90">{serverError.detail}</span> : null}
          </Alert>
        </div>
      ) : null}

      {/* the actions stay in reach while the form scrolls: a fade into the sheet's material, edge to edge; one row on phones
          too (GLISSE-6: two stacked buttons covered half of the room search) */}
      <SheetFooter className="sticky -bottom-5 -mx-5 -mb-5 flex-row flex-wrap gap-2 bg-linear-to-t from-(--mat-thick-solid) from-85% to-transparent px-5 pt-6 pb-5 sm:flex-nowrap sm:justify-end md:-bottom-6 md:-mx-6 md:-mb-6 md:px-6 md:pb-6 max-md:[&_button]:h-11 max-sm:[&_button]:flex-1">
        <Button type="button" variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
        <Button type="submit" {...busyProps(submit.isPending, !!blocked)} aria-describedby={blocked ? `${ids}-blocked` : undefined} data-testid="wish-submit">
          {submit.isPending ? t("busy.sending") : t("moderation.wish.submit")}
        </Button>
        {blocked ? (
          <p id={`${ids}-blocked`} className="order-first basis-full type-footnote text-label-2 sm:mr-auto sm:basis-auto sm:self-center" data-testid="wish-blocked">
            {blocked}
          </p>
        ) : null}
      </SheetFooter>
    </form>
  );
}
