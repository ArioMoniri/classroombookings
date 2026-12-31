"use client";
/**
 * The end of a session (#303): a warning before it, one way out to the sign-in page that keeps the text typed on the
 * page, and the text back afterwards (lib/unsent-text.ts says what is kept, for whom and how long).
 */
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Check, Copy } from "lucide-react";
import { clearHelperFileSession } from "@/components/helper/file-session";
import { Button } from "@/components/ui/button";
import { authSecurity } from "@/lib/api/auth-security";
import { onUnauthorized } from "@/lib/api/client";
import { useMeFull } from "@/lib/api/shell-extra";
import { useI18n } from "@/lib/i18n/provider";
import { sessionEndsAt, subscribeSessionEnd } from "@/lib/session-end";
import { keepUnsent, putBack, setPerson, setUnsent, unsentOf, useListed, watchTyping, type KeptField } from "@/lib/unsent-text";

const MIN = 60_000;
export const WARN_MS = 5 * MIN;
export const LAST_WARN_MS = MIN;
const MAX_TIMER = 2 ** 31 - 1;
const TOAST_ID = "session-end";

/** The next warning before `end`: five minutes ahead, then one minute ahead; `null` when it is past or both are. */
export function nextWarning(end: number, now: number): number | null {
  if (end - now > WARN_MS) return end - WARN_MS;
  if (end - now > LAST_WARN_MS) return end - LAST_WARN_MS;
  return null;
}

/** A 401 can belong to a token that has just been replaced (a password change): ask once before leaving. */
async function stillSignedIn(): Promise<boolean> {
  try {
    return (await fetch("/api/v1/auth/me", { credentials: "same-origin" })).ok;
  } catch {
    return false;
  }
}

/** Whose text it is: the account `GET /auth/me` named (it stays when a later answer is a 401); none before it has. */
let owner = "";
let leaving = false;
/** Keep the typed text, end what belongs to the session, and open the sign-in page once. */
async function leave(): Promise<void> {
  if (leaving) return;
  leaving = true;
  const next = `${window.location.pathname}${window.location.search}`;
  // before anything closes: the helper's own field goes with its sheet
  keepUnsent(owner, next);
  // KVKK (HB-23 review, condition 10): no file hand-over (token + name) survives into the next session
  await clearHelperFileSession().catch(() => undefined);
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load drops every cached query of the dead session
  window.location.assign(`/login?next=${encodeURIComponent(next)}&reason=expired`);
}

/** "Şimdi yeniden giriş yap": this device's session ends first, so signing out does not end the person's other ones. */
async function leaveNow(): Promise<void> {
  try {
    const own = (await authSecurity.sessions()).find((s) => s.current);
    if (own) await authSecurity.endSession(own.id);
  } catch {
    /* the sign-out below ends it */
  }
  await leave();
}

export function SessionEnd() {
  const { t } = useI18n();
  const me = useMeFull();
  const end = useSyncExternalStore(subscribeSessionEnd, sessionEndsAt, () => null);

  const id = me.data?.id;
  useEffect(() => {
    owner = id === undefined ? "" : String(id);
    setPerson(owner);
    // signing out and in again keeps this module: the next person must not write under this one's name
    return () => {
      owner = "";
      setPerson("");
    };
  }, [id]);

  useEffect(() => {
    leaving = false;
    let asking = false;
    const off = onUnauthorized(() => {
      if (leaving || asking) return;
      asking = true;
      void stillSignedIn().then((alive) => {
        asking = false;
        if (!alive) void leave();
      });
    });
    const stop = watchTyping();
    // a reload after the end goes to the sign-in page without a 401
    const onHide = () => {
      const at = sessionEndsAt();
      if (!leaving && at !== null && Date.now() >= at) keepUnsent(owner);
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      off();
      stop();
      window.removeEventListener("pagehide", onHide);
    };
  }, []);

  const warned = useRef(false);
  const warn = useEffectEvent((at: number) => {
    warned.current = true;
    const n = Math.max(1, Math.round((at - Date.now()) / MIN));
    toast.warning(t("auth.session.ending", { n }), {
      id: TOAST_ID,
      duration: Infinity,
      description: t("auth.session.endingText"),
      action: { label: t("auth.session.signInNow"), onClick: () => void leaveNow() },
    });
  });
  const refetch = me.refetch;
  useEffect(() => {
    if (end === null) return;
    if (warned.current) toast.dismiss(TOAST_ID); // a new end is a new session (another tab signed in again)
    warned.current = false;
    let timer = 0;
    let stopped = false;
    const plan = () => {
      const at = nextWarning(end, Date.now());
      if (at === null) return;
      timer = window.setTimeout(() => {
        if (Date.now() < at - 1_000) return plan(); // farther away than one timer can count
        // the end may have moved meanwhile: the answer then runs this effect again
        void refetch().then(() => {
          if (stopped) return;
          if (Date.now() < end) warn(end);
          plan();
        });
      }, Math.min(at - Date.now(), MAX_TIMER));
    };
    plan();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [end, refetch]);
  return null;
}

const TRY_EVERY = 250;
const TRY_FOR = 10_000;

/** The typed text of the session that ended: back into its fields, or listed for copying. */
export function UnsentText() {
  const { t } = useI18n();
  const id = useMeFull().data?.id;
  const user = id === undefined ? "" : String(id);
  const [offers, setOffers] = useState<KeptField[]>([]);
  const [copied, setCopied] = useState<string | null>(null);

  const restored = useEffectEvent(() => toast.success(t("auth.session.restored")));
  useEffect(() => {
    if (!user) return;
    const kept = unsentOf(user);
    if (!kept) return;
    const here = `${window.location.pathname}${window.location.search}` === kept.path;
    let open = here ? kept.fields.filter((f) => !f.offer && !f.keep) : [];
    const rest = kept.fields.filter((f) => !open.includes(f));
    const seen = new Set<string>();
    let back = 0;
    const until = Date.now() + TRY_FOR;
    let timer = 0;
    const step = () => {
      open = open.filter((f) => {
        if (!putBack(f)) {
          seen.delete(f.key);
          return true;
        }
        if (!seen.has(f.key)) {
          seen.add(f.key); // twice in a row: the page has settled
          return true;
        }
        back++;
        return false;
      });
      setUnsent(user, [...open, ...rest]);
      if (open.length && Date.now() < until) {
        timer = window.setTimeout(step, TRY_EVERY);
        return;
      }
      if (back) restored();
      setOffers([...open, ...rest]);
    };
    timer = window.setTimeout(step, 0);
    return () => window.clearTimeout(timer);
  }, [user]);

  const listed = useListed(offers);
  if (!listed.length) return null;
  const close = () => {
    setUnsent(user, []);
    setOffers([]);
    document.getElementById("main")?.focus();
  };
  const copy = async (f: KeptField) => {
    try {
      await navigator.clipboard.writeText(f.value);
      setCopied(f.key);
    } catch {
      toast.error(t("reserve.sync.copyFailed"));
    }
  };
  return (
    <section aria-labelledby="unsent-title" className="mx-4 mt-2 flex flex-col gap-3 rounded-xl bg-fill-2 p-4 sm:mx-6 lg:mx-8" data-testid="unsent-text">
      <div role="status">
        <h2 id="unsent-title" className="type-headline text-label-1">
          {t("auth.session.keptTitle")}
        </h2>
        <p className="type-callout text-label-2">{t("auth.session.keptText")}{listed.some((f) => f.keep) ? ` ${t("auth.session.keptReopen")}` : ""}</p>
      </div>
      <ul className="flex flex-col gap-3">
        {listed.map((f) => (
          <li key={f.key} className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1 basis-48">
              {f.label ? <p className="type-footnote text-label-2">{f.label}</p> : null}
              <p className="max-h-32 overflow-y-auto type-callout wrap-anywhere whitespace-pre-wrap text-label-1">{f.value}</p>
            </div>
            <Button type="button" variant="outline" className="pointer-coarse:min-h-11" aria-label={f.label ? t("reserve.sync.copy", { what: f.label }) : undefined} onClick={() => void copy(f)}>
              {copied === f.key ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copied === f.key ? t("common.copied") : t("common.copy")}
            </Button>
          </li>
        ))}
      </ul>
      <Button type="button" variant="ghost" className="self-start pointer-coarse:min-h-11" onClick={close} data-testid="unsent-close">
        {t("auth.session.keptClose")}
      </Button>
    </section>
  );
}
