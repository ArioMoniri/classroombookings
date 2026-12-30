"use client";
/**
 * Yönetim › KVKK › Talepler (`setup.users`): the data-subject requests (erase, rectify, info; exports are
 * self-service) with their legal deadline — overdue in red, the last week in amber, days left on every open request.
 * Filters: open (default), done, refused, all (`status=all`). Complete (with an optional note) or refuse (a written reason is required). Completing an erasure anonymises the
 * person across the system; the answer's counts are shown, with why it is "partial" (audit records are kept,
 * pseudonymised, for the legal retention). 409 `own_request | last_admin | closed | gone` is shown in the dialog.
 * Consent gates (2026-10-16): an erasure first disconnects the person's push calendars; the result panel lists what
 * happened to each (`result.calendar[]`: events removed / not removed, the grant's revoke state) and the follow-ups a
 * provider left (`result.failures[]`, TR/EN with provider and code) — they never block the erasure.
 */
import { useState } from "react";
import { toast } from "sonner";
import { Alert, Field, Loading } from "@/components/admin/kit";
import { ResponsiveDialog } from "@/components/approvals/responsive-dialog";
import { Button } from "@/components/ui/button";
import { BusyLabel, busyProps } from "@/components/ui/busy-label";
import { Card } from "@/components/ui/card";
import { Input, useShake } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { dueTone, eraseWordOk, erasureCalendars, erasureCounts, erasureFailures, useDecideDsr, useDsrQueue, type Dsr, type QueueFilter } from "@/lib/api/kvkk";
import { errorText, wave1Error } from "@/lib/api/wave1";
import type { MessageKey } from "@/lib/i18n";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { STATUS_TONE, useDateTime } from "@/components/privacy/privacy-section";

/** the queue's filters → `GET /admin/dsr?status=` (`open` = OPEN + IN_PROGRESS, `all` = every queued request) */
const FILTERS = ["open", "done", "refused", "all"] as const;
type Filter = (typeof FILTERS)[number];
const STATUS_PARAM: Record<Filter, QueueFilter> = { open: "open", done: "DONE", refused: "REFUSED", all: "all" };

/** erasure count keys the backend returns → words (#235); a key without one reads "başka kayıt", never a table name */
const COUNT_KEYS: Record<string, MessageKey> = {
  bookings_cancelled: "kvkk.dsr.count.bookings_cancelled",
  bookings_anonymised: "kvkk.dsr.count.bookings_anonymised",
  series_anonymised: "kvkk.dsr.count.series_anonymised",
  inapp_notifications: "kvkk.dsr.count.inapp_notifications",
  notification_deliveries: "kvkk.dsr.count.notification_deliveries",
  notification_outbox: "kvkk.dsr.count.notification_outbox",
  user_channels: "kvkk.dsr.count.user_channels",
  user_identities: "kvkk.dsr.count.user_identities",
  calendar_feed_tokens: "kvkk.dsr.count.calendar_feed_tokens",
  calendar_connections: "kvkk.dsr.count.calendar_connections",
  consents: "kvkk.dsr.count.consents",
  learning: "kvkk.dsr.count.learning",
  audit_pseudonymised: "kvkk.dsr.count.audit_pseudonymised",
  audit_account_rows: "kvkk.dsr.count.audit_account_rows",
  audit_booking_rows: "kvkk.dsr.count.audit_booking_rows",
  known_devices: "kvkk.dsr.count.known_devices",
  channel_deliveries: "kvkk.dsr.count.channel_deliveries",
  channel_link_codes: "kvkk.dsr.count.channel_link_codes",
  sso_invites: "kvkk.dsr.count.sso_invites",
  sso_auth_states: "kvkk.dsr.count.sso_auth_states",
  oauth_states: "kvkk.dsr.count.oauth_states",
  password_reset_tokens: "kvkk.dsr.count.password_reset_tokens",
  multi_bookings: "kvkk.dsr.count.multi_bookings",
  booking_waits: "kvkk.dsr.count.booking_waits",
  settings: "kvkk.dsr.count.settings",
  notice_acks: "kvkk.dsr.count.notice_acks",
  user_departments: "kvkk.dsr.count.user_departments",
  approver_scopes: "kvkk.dsr.count.approver_scopes",
  user_constraints: "kvkk.dsr.count.user_constraints",
  room_acl: "kvkk.dsr.count.room_acl",
  welcome_progress: "kvkk.dsr.count.welcome_progress",
  helper: "kvkk.dsr.count.helper",
  helper_file_stages: "kvkk.dsr.count.helper_file_stages",
  sign_in_security: "kvkk.dsr.count.sign_in_security",
  profile_photo: "kvkk.dsr.count.profile_photo",
  learning_user: "kvkk.dsr.count.learning_user",
};

export function DsrQueue() {
  const { t, locale } = useI18n();
  const [filter, setFilter] = useState<Filter>("open");
  const q = useDsrQueue(STATUS_PARAM[filter]);
  const decide = useDecideDsr();
  const when = useDateTime();
  const [acting, setActing] = useState<{ r: Dsr; refuse: boolean } | null>(null);
  const [text, setText] = useState("");
  // #234: an erasure cannot be undone, so it needs the typed word (the server checks it too: `confirm_word`)
  const [word, setWord] = useState("");
  const [wordRefused, setWordRefused] = useState(false);
  const { ref: wordRef, shake } = useShake<HTMLInputElement>();
  const needsWord = !!acting && acting.r.kind === "erase" && !acting.refuse;
  const wordOk = !needsWord || eraseWordOk(word);
  const wordWrong = needsWord && (wordRefused || (word.trim().length > 0 && !wordOk));
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Dsr | null>(null);
  const rows = q.data ?? [];

  const start = (r: Dsr, refuse: boolean) => {
    setText("");
    setWord("");
    setWordRefused(false);
    setError(null);
    setActing({ r, refuse });
  };
  const submit = () => {
    if (!acting) return;
    if (acting.refuse && text.trim().length < 3) return setError(t("kvkk.dsr.reasonRequired"));
    if (!wordOk) {
      setWordRefused(true);
      shake();
      return wordRef.current?.focus();
    }
    decide.mutate(
      { id: acting.r.id, refuse: acting.refuse, text: text.trim() || null, confirmWord: needsWord ? word.trim() : null },
      {
        onSuccess: (res) => {
          setActing(null);
          setDone(res.kind === "erase" && res.status === "DONE" ? res : null);
          toast.success(acting.refuse ? t("kvkk.dsr.refused") : t("kvkk.dsr.completed"));
        },
        onError: (e) => {
          const err = wave1Error(e);
          if (err.data.code !== "erase_word_mismatch") return setError(errorText(err, locale));
          setWordRefused(true);
          shake();
          wordRef.current?.focus();
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-4" data-testid="dsr-queue">
      <p className="type-callout text-label-2">{t("kvkk.dsr.lead")}</p>
      <SegmentedControl aria-label={t("kvkk.dsr.filter")} value={filter} onValueChange={(v) => setFilter(v as Filter)} options={FILTERS.map((f) => ({ value: f, label: t(`kvkk.dsr.filters.${f}` as MessageKey), testId: `dsr-filter-${f}` }))} />
      {done ? <ErasureResult r={done} onClose={() => setDone(null)} /> : null}
      {q.isLoading ? <Loading /> : null}
      {q.isError ? <Alert tone="error">{errorText(wave1Error(q.error), locale)}</Alert> : null}
      {q.isSuccess && !rows.length ? <p className="rounded-xl bg-fill-3 p-3 type-callout text-label-2" data-testid="dsr-empty">{t(`kvkk.dsr.empty.${filter}` as MessageKey)}</p> : null}
      <ul className="flex flex-col gap-2">
        {rows.map((r) => {
          const tone = dueTone(r);
          return (
            <li key={r.id}>
              <Card className={cn("gap-2 px-4 py-3", tone === "overdue" && "edge-control")} data-testid={`dsr-${r.id}`} data-due={tone}>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="type-headline text-label-1">{t(`privacy.request.kinds.${r.kind}` as MessageKey)}</p>
                  <span className={cn("rounded-full px-2 type-caption", STATUS_TONE[r.status] ?? "bg-fill-2 text-label-2")}>{t(`privacy.status.${r.status}` as MessageKey)}</span>
                  {tone !== "closed" ? (
                    <span className={cn("rounded-full px-2 type-caption font-medium", tone === "overdue" ? "bg-status-infeasible text-status-infeasible-fg" : tone === "soon" ? "bg-status-warning text-status-warning-fg" : "bg-fill-2 text-label-2")} data-testid={`dsr-days-${r.id}`}>
                      {tone === "overdue" ? t("kvkk.dsr.overdue", { n: Math.abs(r.days_left ?? 0) }) : t("kvkk.dsr.daysLeft", { n: r.days_left ?? 0 })}
                    </span>
                  ) : null}
                </div>
                <p className="type-callout text-label-1">{r.subject ?? t("kvkk.dsr.unknownSubject")}</p>
                <p className="type-footnote text-label-2">
                  {t("privacy.request.created", { date: when(r.created_at) })}
                  {r.due_at ? ` · ${t("kvkk.dsr.dueOn", { date: when(r.due_at) })}` : ""}
                  {r.handled_at ? ` · ${t("kvkk.dsr.handledOn", { date: when(r.handled_at) })}` : ""}
                </p>
                {r.note ? <p className="rounded-md bg-fill-3 px-2.5 py-1.5 type-callout text-label-1">{r.note}</p> : null}
                {r.refusal_reason ? <p className="type-footnote text-label-1">{t("privacy.request.refusal", { reason: r.refusal_reason })}</p> : null}
                {r.status === "DONE" && r.kind === "erase" && (erasureCounts(r.result).length || erasureFailures(r.result).length || erasureCalendars(r.result).length) ? (
                  <Button variant="link" size="sm" className="self-start" onClick={() => setDone(r)}>
                    {t("kvkk.dsr.showResult")}
                  </Button>
                ) : null}
                {r.status === "OPEN" || r.status === "IN_PROGRESS" ? (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" className="pointer-coarse:min-h-11" onClick={() => start(r, false)} data-testid={`dsr-complete-${r.id}`}>
                      {r.kind === "erase" ? t("kvkk.dsr.erase") : t("kvkk.dsr.complete")}
                    </Button>
                    <Button size="sm" variant="outline" className="pointer-coarse:min-h-11" onClick={() => start(r, true)} data-testid={`dsr-refuse-${r.id}`}>
                      {t("kvkk.dsr.refuse")}
                    </Button>
                  </div>
                ) : null}
              </Card>
            </li>
          );
        })}
      </ul>

      <ResponsiveDialog
        open={!!acting}
        onOpenChange={(o) => !o && !decide.isPending && setActing(null)}
        title={acting ? (acting.refuse ? t("kvkk.dsr.refuseTitle") : acting.r.kind === "erase" ? t("kvkk.dsr.eraseTitle", { who: acting.r.subject ?? "" }) : t("kvkk.dsr.completeTitle")) : ""}
        description={acting ? (acting.refuse ? t("kvkk.dsr.refuseLead") : acting.r.kind === "erase" ? t("kvkk.dsr.eraseLead") : t("kvkk.dsr.completeLead")) : undefined}
        role="alertdialog"
        testId="dsr-dialog"
        footer={
          <>
            <Button variant="ghost" onClick={() => setActing(null)} disabled={decide.isPending}>
              {t("crbs.common.cancel")}
            </Button>
            <Button variant={acting?.r.kind === "erase" && !acting.refuse ? "destructive" : "default"} onClick={submit} {...busyProps(decide.isPending, !wordOk)} data-testid="dsr-confirm">
              <BusyLabel busy={decide.isPending} label={t("busy.saving")}>
                {acting?.refuse ? t("kvkk.dsr.refuse") : acting?.r.kind === "erase" ? t("kvkk.dsr.eraseConfirm") : t("kvkk.dsr.complete")}
              </BusyLabel>
            </Button>
          </>
        }
      >
        {acting?.r.note ? <p className="rounded-md bg-fill-3 px-2.5 py-1.5 type-callout text-label-1">{acting.r.note}</p> : null}
        <Field label={acting?.refuse ? t("kvkk.dsr.reason") : t("kvkk.dsr.note")} htmlFor="dsr-text" hint={acting?.refuse ? t("kvkk.dsr.reasonHint") : t("kvkk.dsr.noteHint")}>
          <Textarea id="dsr-text" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} data-testid="dsr-text" />
        </Field>
        {needsWord ? (
          <Field label={t("kvkk.dsr.typeWord")} htmlFor="dsr-word">
            <Input
              id="dsr-word"
              ref={wordRef}
              className="t-input"
              value={word}
              onChange={(e) => {
                setWord(e.target.value);
                setWordRefused(false);
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                submit();
              }}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={wordWrong || undefined}
              aria-describedby={wordWrong ? "dsr-word-error" : undefined}
              data-testid="dsr-word"
            />
            {wordWrong ? (
              <p id="dsr-word-error" role="status" className="type-footnote text-status-infeasible-fg" data-testid="dsr-word-error">
                {t("kvkk.dsr.wrongWord")}
              </p>
            ) : null}
          </Field>
        ) : null}
        {error ? <Alert tone="error" testId="dsr-error">{error}</Alert> : null}
      </ResponsiveDialog>
    </div>
  );
}

const REVOKE_KEYS = new Set(["done", "not_supported", "failed", "queued", "unreadable", "none"]);

function ErasureResult({ r, onClose }: { r: Dsr; onClose: () => void }) {
  const { t, locale } = useI18n();
  const counts = erasureCounts(r.result).filter((c) => c.n > 0);
  const failures = erasureFailures(r.result);
  const calendars = erasureCalendars(r.result);
  const provider = (p: string) => (p === "google" || p === "microsoft" ? t(`calendarPush.provider.${p}`) : p);
  return (
    <div className="flex flex-col gap-2" data-testid="dsr-result-panel">
      {failures.length ? (
        <Alert tone="warning" title={t("kvkk.dsr.failuresTitle", { n: failures.length })} testId="dsr-failures">
          <p>{t("kvkk.dsr.failuresLead")}</p>
          <ul className="mt-1 flex flex-col gap-1.5">
            {failures.map((f, i) => (
              <li key={`${f.provider}-${f.code}-${i}`} data-testid={`dsr-failure-${f.provider}-${f.code}`}>
                <span className="font-semibold">{provider(f.provider)}</span>
                {": "}
                {locale === "tr" ? f.message_tr : f.message_en}
                {f.code ? <span className="ml-1.5 rounded bg-fill-2 px-1 font-mono type-caption">{f.code}</span> : null}
                {f.error ? <span className="block break-words type-footnote opacity-80">{t("kvkk.dsr.providerSaid", { error: f.error })}</span> : null}
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}
      <Alert tone="success" title={t("kvkk.dsr.resultTitle", { who: r.subject ?? "" })} testId="dsr-result" action={<Button size="sm" variant="ghost" onClick={onClose}>{t("common.close")}</Button>}>
        {counts.length ? (
          <ul className="mt-1 grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
            {counts.map((c) => (
              <li key={c.key}>
                <span className="font-semibold tabular-nums">{c.n}</span> {t(COUNT_KEYS[c.key] ?? "kvkk.dsr.count.other")}
              </li>
            ))}
          </ul>
        ) : (
          <p>{t("kvkk.dsr.nothingStored")}</p>
        )}
        {calendars.length ? (
          <div className="mt-2" data-testid="dsr-calendar">
            <p className="font-semibold">{t("kvkk.dsr.calendarTitle")}</p>
            <ul className="grid gap-0.5">
              {calendars.map((c, i) => (
                <li key={`${c.provider}-${i}`} data-testid={`dsr-calendar-${c.provider}`} data-revoke={c.revoke}>
                  <span className="font-medium">{provider(c.provider)}</span>
                  {c.events !== null ? ` · ${t("kvkk.dsr.calendarEvents", { removed: c.events_removed, events: c.events })}` : ""}
                  {c.events_failed ? ` · ${t("kvkk.dsr.calendarFailed", { n: c.events_failed })}` : ""}
                  {` · ${REVOKE_KEYS.has(c.revoke) ? t(`kvkk.dsr.revoke.${c.revoke as "done"}`) : c.revoke}`}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <p className="mt-2 type-footnote" data-testid="dsr-partial">{t("kvkk.dsr.partial")}</p>
      </Alert>
    </div>
  );
}
