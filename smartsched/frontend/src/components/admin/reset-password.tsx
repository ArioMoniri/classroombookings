"use client";
/**
 * /reset-password: request a one-time code (never reveals whether the account exists; without SMTP the
 * administrators are notified) and set a new password with the code. The links of the e-mails carry the code after
 * the `#` (#444), which no server, log or referrer sees; it is read once and taken out of the address (and out of the
 * browser's history) before anything else happens. `?token=` of an older mail works the same way.
 * T-R2-06 (R2-A-06, R2-S-12): no LDAP sentence; the page names the 24-hour code lifetime. AUX12-F07 (fix-h): the new
 * password goes through SetPasswordForm (12 characters, show/hide, one field) and the request field carries the SSO line.
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { BusyLabel } from "@/components/ui/busy-label";
import { Input } from "@/components/ui/input";
import { crbs, useCrbsMutation } from "@/lib/api/crbs";
import { SetPasswordForm } from "@/components/auth/set-password-form";
import { CREDENTIAL_FORM } from "@/components/auth/credential-form";
import { useI18n } from "@/lib/i18n/provider";
import { useHydrated } from "@/lib/use-hydrated";
import { linkCode, withoutLinkCode } from "@/lib/reset-link";
import { Alert, Field } from "./kit";
import { PublicCard } from "./public-card";

export function ResetPassword() {
  // the server never sees the part after the #, so the code is read in the browser. The form is built anew only for a
  // link that carries one: an address typed before the page was ready stays in the field
  const [link, setLink] = useState({ n: 0, code: "" });
  useEffect(() => {
    const read = () => {
      const code = linkCode(window.location);
      if (!code) return;
      window.history.replaceState(null, "", withoutLinkCode(window.location));
      setLink((l) => ({ n: l.n + 1, code }));
    };
    read();
    // the link pasted into a tab that shows this page already: only the part after the # changes, nothing loads
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  return <Steps key={link.n} initialToken={link.code} />;
}

function Steps({ initialToken }: { initialToken: string }) {
  const [mode, setMode] = useState<"request" | "confirm">(initialToken ? "confirm" : "request");
  // #305: the pressed button goes with its step; the next step's first field takes the focus
  const [moved, setMoved] = useState(false);
  const go = (to: "request" | "confirm") => {
    setMoved(true);
    setMode(to);
  };
  return mode === "request" ? <RequestForm autoFocus={moved} onHaveCode={() => go("confirm")} /> : <ConfirmForm autoFocus={moved} initialToken={initialToken} onBack={() => go("request")} />;
}

function RequestForm({ autoFocus, onHaveCode }: { autoFocus: boolean; onHaveCode: () => void }) {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const answer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sent) answer.current?.focus();
  }, [sent]);
  const m = useCrbsMutation(() => crbs.auth.requestReset(email.trim()));
  const hydrated = useHydrated(); // HB18-F02: no native submit before hydration
  return (
    <PublicCard title={t("crbs.reset.title")} lead={t("crbs.reset.lead")}>
      {sent ? (
        <div ref={answer} tabIndex={-1} className="rounded-xl outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-(--focus)" data-testid="reset-answer">
          <Alert tone="success" testId="reset-requested">
            {t("crbs.reset.requested")}
          </Alert>
        </div>
      ) : (
        <form
          {...CREDENTIAL_FORM}
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            m.mutate(undefined, { onSuccess: () => setSent(true), onError: () => setSent(true) });
          }}
        >
          <Field label={t("crbs.reset.identifier")} htmlFor="rs-email" hint={t("auth.setPassword.ssoLine")}>
            <Input id="rs-email" autoFocus={autoFocus} autoComplete="username" autoCapitalize="none" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Button type="submit" size="lg" disabled={!hydrated || !email.trim()} busy={m.isPending}>
            <BusyLabel busy={m.isPending} label={t("busy.working")}>
            {t("crbs.reset.send")}</BusyLabel>
          </Button>
        </form>
      )}
      <div className="mt-4 flex flex-wrap justify-between gap-2 type-callout">
        <Button variant="link" className="px-0" onClick={onHaveCode}>
          {t("crbs.reset.haveCode")}
        </Button>
        <Link href="/login" className="inline-flex items-center text-tint-text underline-offset-4 hover:underline pointer-coarse:min-h-11">
          {t("crbs.reset.backToLogin")}
        </Link>
      </div>
    </PublicCard>
  );
}

/**
 * AUX12-F07 (fix-h-2026-10-18): the code, then the one set-password form of the sign-in flow (auth.md §4.5,
 * `SetPasswordForm`): one field with show/hide, "En az 12 karakter" as the backend requires, the live counter.
 */
function ConfirmForm({ autoFocus, initialToken, onBack }: { autoFocus: boolean; initialToken: string; onBack: () => void }) {
  const { t } = useI18n();
  const [token, setToken] = useState(initialToken);
  const [wrong, setWrong] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const refused = () => {
    setWrong(true);
    field.current?.focus();
  };
  return (
    <PublicCard title={t("crbs.reset.newTitle")} lead={t("crbs.reset.newLead")}>
      <div className="flex flex-col gap-4">
        <Field label={t("crbs.reset.code")} htmlFor="rs-token">
          <Input
            ref={field}
            id="rs-token"
            autoFocus={autoFocus}
            className="font-mono"
            autoComplete="one-time-code"
            required
            aria-invalid={wrong || undefined}
            value={token}
            onChange={(e) => {
              setToken(e.target.value);
              setWrong(false);
            }}
          />
        </Field>
        {/* #302: the link of the e-mail fills the code in; one the person typed or changed is told apart from it */}
        <SetPasswordForm mode="reset" token={token.trim()} title={false} typedCode={initialToken && token.trim() === initialToken.trim() ? null : { onRefused: refused }} />
        <Button type="button" variant="link" className="self-start px-0 pointer-coarse:min-h-11" onClick={onBack}>
          {t("crbs.reset.needCode")}
        </Button>
      </div>
    </PublicCard>
  );
}
