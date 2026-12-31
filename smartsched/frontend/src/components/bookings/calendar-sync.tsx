"use client";
import { focusAfter } from "./focus-after";
/**
 * "Sync to calendar" (docs/product/calendar-sync-api.md): private subscription links for my bookings, a room
 * and a department (https + webcal, with copy buttons), "Add to Google Calendar" / "Add to Outlook" through
 * the providers' add-by-URL pages, Apple Calendar through webcal, and a reset of the private link. Two-way
 * push connectors appear only when an administrator configured them (`configured: true`); there is never a
 * disabled or fake "Connect" button.
 *
 * Consent gates (2026-10-16): with the calendar-sync sign-off on, `GET /calendar/sync` `consent` says whether the
 * person's `calendar_sync` consent is still missing; "Create link", "Reset" and "Connect" then open the inline consent
 * step first (`privacy/calendar-consent.tsx`) and continue once it is given. A 409 `consent_required` that arrives
 * anyway shows the backend's sentence with a link to `grant_path` (Profil › Gizlilik).
 *
 * FL-R20-ACA-001: without a panel address no calendar service can reach a link. As in the "Takvimime ekle" sheet, none is
 * made then and the server's sentence says why. An earlier link is not shown or reset either: a reset would stop what
 * still works and give a link that cannot; "Takvimime ekle" has the .ics file and Profil › Takvim removes a link.
 *
 * The server keeps only a hash of a link's token and shows it once, when the link is made. The panel keeps
 * that token for the browser tab (sessionStorage, per user), so /bookings and /my-bookings show the same
 * links; after the tab is closed the user makes a new link (or resets them all).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, CalendarSync as CalendarSyncIcon, Check, ChevronDown, Copy, ExternalLink, Link2, RefreshCw, Unplug } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { crbs, crbsError, useCrbsMe, useCrbsMutation, type FeedTokenCreated, type SyncStatus } from "@/lib/api/crbs";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { Alert, ConfirmDialog, Loading, SelectField } from "@/components/admin/kit";
import { CalendarConsentStep, ConsentRefusal, consentRefusal, needsCalendarConsent } from "@/components/privacy/calendar-consent";
import { bookingErrorMessage } from "./booking-errors";
import { useBookingFormat } from "./use-booking-format";
import { googleSubscribeUrl, outlookSubscribeUrl, webcalUrl } from "./reserve-model";

const SYNC_KEY = ["crbs", "calendar-sync"] as const;
const storeKey = (uid: number) => `smartsched.calendar-link.${uid}`;
const listeners = new Set<() => void>();

function readLink(uid: number | undefined): string | null {
  if (!uid || typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(storeKey(uid));
  } catch {
    return null;
  }
}

function writeLink(uid: number, link: Pick<FeedTokenCreated, "urls" | "hint"> | null) {
  try {
    if (link) window.sessionStorage.setItem(storeKey(uid), JSON.stringify({ urls: link.urls, hint: link.hint }));
    else window.sessionStorage.removeItem(storeKey(uid));
  } catch {
    /* storage blocked: the links live until the next render only */
  }
  for (const l of listeners) l();
}

function useStoredLink(uid: number | undefined): Pick<FeedTokenCreated, "urls" | "hint"> | null {
  const raw = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    () => readLink(uid),
    () => null,
  );
  return useMemo(() => {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Pick<FeedTokenCreated, "urls" | "hint">;
    } catch {
      return null;
    }
  }, [raw]);
}

function absolute(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  return typeof window !== "undefined" ? `${window.location.origin}${url}` : url;
}

export function CalendarSyncPanel({ roomId, departmentId }: { roomId?: number | null; departmentId?: number | null }) {
  const { t, locale } = useI18n();
  const fmt = useBookingFormat();
  const qc = useQueryClient();
  const me = useCrbsMe();
  const uid = me.data?.id;
  const status = useQuery({ queryKey: SYNC_KEY, queryFn: crbs.calendar.sync, retry: false, staleTime: 30_000 });
  const options = useQuery({ queryKey: ["crbs", "calendar-options"], queryFn: crbs.calendar.options, retry: false, staleTime: 5 * 60_000 });
  const stored = useStoredLink(uid);
  // #213: Profil › Takvim can renew or remove this link; a stored copy that is no longer listed does not work any more
  const link = stored && status.data?.feeds.tokens.some((x) => x.hint === stored.hint) ? stored : null;
  const [advanced, setAdvanced] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [room, setRoom] = useState<number | null>(roomId ?? null);
  const [dept, setDept] = useState<number | null>(departmentId ?? me.data?.department_id ?? null);
  useConnectResult();

  const onLink = (made: FeedTokenCreated, only = false) => {
    if (uid) writeLink(uid, made);
    qc.setQueryData<SyncStatus>(SYNC_KEY, (old) => old && { ...old, feeds: { ...old.feeds, tokens: [...(only ? [] : old.feeds.tokens), { id: made.id, label: made.label, hint: made.hint }] } });
    void qc.invalidateQueries({ queryKey: SYNC_KEY });
  };
  const create = useCrbsMutation(() => crbs.calendar.createToken("SmartSched"));
  const reset = useCrbsMutation(() => crbs.calendar.reset());
  const [ask, setAsk] = useState<"create" | "reset" | null>(null);
  const [refusal, setRefusal] = useState<{ text: string; href: string } | null>(null);
  const fail = (e: unknown) => {
    const r = consentRefusal(e, locale);
    if (!r) return void toast.error(bookingErrorMessage(crbsError(e), t));
    // the consent went missing meanwhile (withdrawn in another tab, the sign-off switched on): say so where the
    // person is, and refresh the state so the next try asks for it first
    setRefusal(r);
    setConfirm(false);
    void qc.invalidateQueries({ queryKey: SYNC_KEY });
  };

  const s = status.data;
  const rooms = options.data?.rooms ?? [];
  const departments = options.data?.departments ?? [];
  // T-R1-17 (R1-A-20, U-23): no invented default (the alphabetically first department, the first room): the caller's
  // own department when the account has one, else "Bölüm seçin" / "Derslik seçin" and no link until one is picked
  // #300: a link only for what the server lets this person open, also when the account or the page names another one
  const roomPick = rooms.find((r) => r.id === (room ?? roomId))?.id ?? null;
  const deptPick = departments.find((d) => d.id === (dept ?? departmentId ?? me.data?.department_id))?.id ?? null;
  const roomName = rooms.find((r) => r.id === roomPick)?.name ?? "";
  const deptName = departments.find((d) => d.id === deptPick)?.name ?? "";
  const configured = (s?.connectors ?? []).filter((c) => c.configured);
  const needsConsent = needsCalendarConsent(s);
  const noAddress = s?.enabled && s.feeds.link?.reason === "no_public_url" ? s.feeds.link : null;
  const doCreate = () => {
    setRefusal(null);
    create.mutate(undefined, {
      onSuccess: (made) => {
        onLink(made);
        // the pressed button is gone: the new link has the focus, as after a reset (#216)
        focusAfter(['[data-testid="sync-url-mine"]']);
      },
      onError: (e) => {
        fail(e);
        focusAfter(['[data-testid="sync-create"]']);
      },
    });
  };
  const startCreate = () => (needsConsent ? setAsk("create") : doCreate());
  // #217: leaving the question without a reset goes back to the button that asked it, inside the open "Gelişmiş"
  const closeConfirm = (open: boolean) => {
    setConfirm(open);
    if (!open) focusAfter(['[data-testid="sync-reset"]']);
  };
  const startReset = () => {
    setRefusal(null);
    if (needsConsent) setAsk("reset");
    else setConfirm(true);
  };

  return (
    <div className="flex flex-col gap-4" data-testid="calendar-sync">
      <p className="type-callout text-label-2">{t("reserve.sync.lead")}</p>
      {status.isLoading ? <Loading label={t("reserve.sync.loading")} /> : null}
      {status.isError ? <Alert tone="error">{bookingErrorMessage(crbsError(status.error), t)}</Alert> : null}
      {/* T-R2-15 (R2-S-11, R2-M-10): the disabled state is the card's quiet text, not a live region ("toast") */}
      {s && !s.enabled ? <p className="type-callout text-label-2" data-testid="sync-off">{t("reserve.sync.disabled")}</p> : null}
      {noAddress ? (
        <div className="flex flex-col items-start gap-2">
          <p className="type-callout text-label-2" data-testid="sync-no-address">
            {locale === "tr" ? noAddress.message_tr : noAddress.message_en}
          </p>
          <Link href="/profile?calendar=1#calendar" className={cn(buttonVariants({ variant: "outline" }), "pointer-coarse:min-h-11")} data-testid="sync-export-link">
            <CalendarPlus aria-hidden />
            {t("calendarExport.open")}
          </Link>
        </div>
      ) : null}
      {s?.enabled && !noAddress ? (
        link ? (
          <>
            <FeedRow id="mine" title={t("reserve.sync.mine")} url={absolute(link.urls.mine)} name={t("reserve.sync.mine")} />
            {rooms.length ? (
              <FeedRow
                id="room"
                title={roomName ? t("reserve.sync.room", { name: roomName }) : t("reserve.sync.roomTitle")}
                url={roomPick ? absolute(link.urls.room.replace("{id}", String(roomPick))) : ""}
                name={roomName}
                picker={
                  <SelectField aria-label={t("reserve.sync.pickRoom")} value={String(roomPick ?? "")} onChange={(e) => setRoom(e.target.value ? Number(e.target.value) : null)} data-testid="sync-room-select">
                    {roomPick === null ? <option value="">{t("reserve.sync.choose")}</option> : null}
                    {rooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </SelectField>
                }
              />
            ) : null}
            {departments.length ? (
              <FeedRow
                id="department"
                title={deptName ? t("reserve.sync.department", { name: deptName }) : t("reserve.sync.departmentTitle")}
                url={deptPick ? absolute(link.urls.department.replace("{id}", String(deptPick))) : ""}
                name={deptName}
                picker={
                  <SelectField aria-label={t("reserve.sync.pickDepartment")} value={String(deptPick ?? "")} onChange={(e) => setDept(e.target.value ? Number(e.target.value) : null)} data-testid="sync-dept-select">
                    {deptPick === null ? <option value="">{t("reserve.sync.chooseDepartment")}</option> : null}
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </SelectField>
                }
              />
            ) : null}
            <p className="type-footnote text-label-3">
              {t("reserve.sync.private")} {t("reserve.sync.googleNote")}
            </p>
            <div>
              <Button variant="ghost" onClick={startReset} disabled={reset.isPending || ask !== null} data-testid="sync-reset">
                <RefreshCw aria-hidden />
                {t("reserve.sync.reset")}
              </Button>
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-2">
            {/* T-R1-17 (R1-A-21): with a link in place (made on another device) the only action is a reset, which
                revokes the old link; a second set is never added. Each link is described by its dates, not "154Y". */}
            <p className="type-callout text-label-2" data-testid="sync-existing">
              {s.feeds.tokens.length
                ? t("reserve.sync.existingDated", {
                    n: s.feeds.tokens.length,
                    // HX12B-F03: one date is said once ("18.10.2026 tarihinde oluşturuldu", not three times)
                    dates: [...new Set(s.feeds.tokens.map((x) => (x.created_at ? t("reserve.sync.madeOn", { date: fmt.short(x.created_at.slice(0, 10)) }) : x.hint)))].join(", "),
                  })
                : t("reserve.sync.none")}
            </p>
            <div className="flex flex-wrap gap-2">
              {s.feeds.tokens.length ? (
                // HX12B-F03: resetting breaks every subscribed calendar: not this page's primary, behind "Gelişmiş" (the
                // confirm names the effect)
                <details className="group w-full rounded-xl" open={advanced} onToggle={(e) => setAdvanced(e.currentTarget.open)} data-testid="sync-advanced">
                  <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg py-1 type-callout text-label-2 outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus) pointer-coarse:min-h-11">
                    <ChevronDown className="size-4 transition-transform duration-(--dur-fast) group-open:rotate-180" aria-hidden />
                    {t("reserve.sync.advanced")}
                  </summary>
                  <Button variant="outline" className="mt-2" onClick={startReset} disabled={reset.isPending || ask !== null} aria-expanded={needsConsent ? ask === "reset" : undefined} data-testid="sync-reset">
                    <RefreshCw aria-hidden />
                    {t("reserve.sync.reset")}
                  </Button>
                </details>
              ) : (
                <Button onClick={startCreate} disabled={create.isPending || ask !== null} aria-expanded={needsConsent ? ask === "create" : undefined} data-testid="sync-create">
                  <Link2 aria-hidden />
                  {t("reserve.sync.create")}
                </Button>
              )}
            </div>
          </div>
        )
      ) : null}
      {s?.enabled && !noAddress && ask ? (
        <CalendarConsentStep
          onGranted={() => {
            const next = ask;
            setAsk(null);
            if (next === "create") doCreate();
            else setConfirm(true);
          }}
          onCancel={() => setAsk(null)}
        />
      ) : null}
      {refusal ? <ConsentRefusal refusal={refusal} /> : null}
      {s?.enabled && configured.length ? <Connectors connectors={configured} needsConsent={needsConsent} /> : null}
      <ConfirmDialog
        open={confirm}
        onOpenChange={closeConfirm}
        title={t("reserve.sync.resetTitle")}
        description={t("reserve.sync.resetBody")}
        confirmLabel={t("reserve.sync.reset")}
        busy={reset.isPending}
        onConfirm={() =>
          reset.mutate(undefined, {
            onSuccess: (made) => {
              onLink(made, true);
              setConfirm(false);
              // say what happened and put focus on the new link (persona U-22)
              toast.success(t("wave1.sync.resetDone"));
              focusAfter(['[data-testid^="sync-url"]']);
            },
            onError: fail,
          })
        }
      />
    </div>
  );
}

function FeedRow({ id, title, url, name, picker }: { id: string; title: string; url: string; name: string; picker?: React.ReactNode }) {
  const { t } = useI18n();
  const field = useRef<HTMLTextAreaElement>(null);
  // motion audit T11: the pressed button answers itself ("Kopyalandı") beside the toast
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(null), 1500);
    return () => window.clearTimeout(id);
  }, [copied]);
  // T-R2-15 (R2-A-12): a refused clipboard (permission, insecure context) is told and the link is selected to copy by hand
  const copy = async (text: string) => {
    try {
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(text);
      setCopied(text);
      toast.success(t("reserve.sync.copied"));
    } catch {
      field.current?.focus();
      field.current?.select();
      toast.error(t("reserve.sync.copyFailed"));
    }
  };
  const webcal = url ? webcalUrl(url) : "";
  const label = `SmartSched – ${name}`;
  return (
    <section className="flex flex-col gap-2 rounded-xl bg-fill-2 p-3" aria-label={title} data-testid={`sync-feed-${id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 type-subheadline font-medium text-label-1">
          <CalendarSyncIcon className="size-4 text-label-2" aria-hidden />
          {title}
        </h3>
        {picker ? <div className="min-w-40">{picker}</div> : null}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        {/* the link wraps inside its box (break-all) instead of running past it (R2-S-21) */}
        <Textarea ref={field} readOnly rows={2} value={url} aria-label={`${title}: ${t("reserve.sync.https")}`} onFocus={(e) => e.currentTarget.select()} className="min-h-0 min-w-0 flex-1 resize-none break-all font-mono type-footnote pointer-coarse:min-h-11" data-testid={`sync-url-${id}`} />
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button variant="outline" className="min-h-11 sm:min-h-0" aria-label={copied && copied === url ? t("common.copied") : t("reserve.sync.copy", { what: t("reserve.sync.https") })} onClick={() => void copy(url)} disabled={!url} data-testid={`sync-copy-${id}`}>
            {copied && copied === url ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied && copied === url ? t("common.copied") : t("reserve.sync.copyShort")}
          </Button>
          <Button variant="outline" className="min-h-11 sm:min-h-0" aria-label={copied && copied === webcal ? t("common.copied") : t("reserve.sync.copy", { what: t("reserve.sync.webcal") })} onClick={() => void copy(webcal)} disabled={!url} data-testid={`sync-copy-webcal-${id}`}>
            {copied && copied === webcal ? <Check aria-hidden /> : <CalendarPlus aria-hidden />}
            {copied && copied === webcal ? t("common.copied") : t("reserve.sync.copyWebcal")}
          </Button>
        </div>
      </div>
      {url ? (
        <div className="flex flex-wrap gap-1.5">
          <Button variant="secondary" size="sm" className="min-h-11 sm:min-h-0" nativeButton={false} render={<a href={googleSubscribeUrl(url)} target="_blank" rel="noopener noreferrer" data-testid={`sync-google-${id}`} />}>
            <ExternalLink aria-hidden />
            {t("reserve.sync.google")}
          </Button>
          <Button variant="secondary" size="sm" className="min-h-11 sm:min-h-0" nativeButton={false} render={<a href={outlookSubscribeUrl(url, label, true)} target="_blank" rel="noopener noreferrer" data-testid={`sync-outlook-${id}`} />}>
            <ExternalLink aria-hidden />
            {t("reserve.sync.outlook")}
          </Button>
          <Button variant="secondary" size="sm" className="min-h-11 sm:min-h-0" nativeButton={false} render={<a href={webcal} data-testid={`sync-apple-${id}`} />}>
            <CalendarPlus aria-hidden />
            {t("reserve.sync.apple")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function Connectors({ connectors, needsConsent }: { connectors: { provider: string; label: string; connected: boolean; status?: string | null; account_email?: string | null }[]; needsConsent: boolean }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const path = usePathname();
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<{ provider: string; text: string; href: string } | null>(null);
  const connect = async (provider: string) => {
    setBusy(provider);
    setRefusal(null);
    try {
      const { authorize_url } = await crbs.calendar.connect(provider, path || "/my-bookings");
      window.location.assign(authorize_url);
    } catch (e) {
      const r = consentRefusal(e, locale);
      if (r) {
        setRefusal({ provider, ...r });
        void qc.invalidateQueries({ queryKey: SYNC_KEY });
      } else toast.error(t("reserve.sync.connectError", { message: bookingErrorMessage(crbsError(e), t) }));
      setBusy(null);
    }
  };
  const startConnect = (provider: string) => (needsConsent ? setAsk(provider) : void connect(provider));
  const disconnect = async (provider: string) => {
    setBusy(provider);
    try {
      await crbs.calendar.disconnect(provider);
      await qc.invalidateQueries({ queryKey: SYNC_KEY });
    } catch (e) {
      toast.error(bookingErrorMessage(crbsError(e), t));
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="flex flex-col gap-2" aria-label={t("reserve.sync.connectLead")} data-testid="sync-connectors">
      <p className="type-footnote text-label-2">{t("reserve.sync.connectLead")}</p>
      {connectors.map((c) => {
        const label = c.provider === "google" ? t("reserve.sync.connectGoogle") : c.provider === "microsoft" ? t("reserve.sync.connectMicrosoft") : c.label;
        return (
          <div key={c.provider} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-fill-2 px-3 py-2">
              <span className="type-callout text-label-1">{c.connected ? t("reserve.sync.connected", { account: c.account_email ?? c.label }) : c.label}</span>
              {c.connected && c.status !== "REAUTH" ? (
                <Button variant="ghost" size="sm" onClick={() => void disconnect(c.provider)} disabled={busy === c.provider}>
                  <Unplug aria-hidden />
                  {t("reserve.sync.disconnect")}
                </Button>
              ) : (
                <Button variant="outline" size="sm" onClick={() => startConnect(c.provider)} disabled={busy === c.provider || ask === c.provider} data-testid={`sync-connect-${c.provider}`}>
                  {c.status === "REAUTH" ? t("reserve.sync.reconnect") : label}
                </Button>
              )}
            </div>
            {ask === c.provider ? (
              <CalendarConsentStep
                testId={`sync-consent-${c.provider}`}
                onGranted={() => {
                  setAsk(null);
                  void connect(c.provider);
                }}
                onCancel={() => setAsk(null)}
              />
            ) : null}
            {refusal?.provider === c.provider ? <ConsentRefusal refusal={refusal} /> : null}
          </div>
        );
      })}
    </section>
  );
}

/** After the OAuth round trip the backend redirects with `?calendar=connected|error&provider=…`. */
function useConnectResult() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const params = useSearchParams();
  const done = useRef(false);
  const result = params.get("calendar");
  useEffect(() => {
    if (!result || done.current) return;
    done.current = true;
    if (result === "connected") toast.success(t("reserve.sync.connectedToast"));
    else toast.error(t("reserve.sync.connectError", { message: params.get("reason") ?? "" }));
    void qc.invalidateQueries({ queryKey: SYNC_KEY });
  }, [params, qc, result, t]);
}
