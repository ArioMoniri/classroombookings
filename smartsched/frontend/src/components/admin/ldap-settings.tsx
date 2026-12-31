"use client";
/**
 * /admin/authentication, Kurulum › Oturum açma (IA lane C, docs/design/v3/ia-simplify-2026-12.md §3.3): the CRBS
 * LDAP sign-in (`settings/Authentication`, a "test" that binds without saving, #ldap), then the cards that were
 * Ayarlar tabs: Microsoft ile giriş (#sso, planning.admin), Giriş güvenliği (#signin-security, setup.authentication)
 * and the security.txt contact (#security-contact, administrators). `/settings?tab=sso|ldap|signin-security` redirect here.
 */
import { PlugZap } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { SettleStack, SettlingCard } from "@/components/common/settle-stack";
import { Button } from "@/components/ui/button";
import { BusyLabel } from "@/components/ui/busy-label";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { crbs, crbsError, useCrbsMutation, useDepartments, useLdapSettings, useRoles, type LdapSettings, type LdapTestOut } from "@/lib/api/crbs";
import { usePermissions } from "@/lib/permissions";
import { useI18n } from "@/lib/i18n/provider";
import { roleLabel } from "@/lib/i18n/roles";
import type { MessageKey } from "@/lib/i18n";
import { bookingErrorMessage } from "@/components/bookings/booking-errors";
import { SsoSettings } from "@/components/identity/sso-settings";
import { SecurityContactCard } from "@/components/settings/security-contact";
import { SigninSecuritySettings } from "@/components/settings/signin-security";
import { ldapTestText } from "./ldap-test-text";
import { Alert, Field, FieldRow, PageTitle, SectionTitle, SelectField } from "./kit";

export function LdapSettingsView() {
  const { t } = useI18n();
  const { can } = usePermissions();
  return (
    <SettleStack className="flex max-w-[960px] flex-col gap-8" data-testid="authentication-settings">
      <PageTitle title={t("admin.authentication.title")} subtitle={t("admin.authentication.lead")} className="mb-0" />
      <section id="ldap" aria-labelledby="ldap-h" className="flex scroll-mt-16 flex-col gap-3">
        <SectionTitle id="ldap-h">{t("admin.authentication.ldap")}</SectionTitle>
        <LdapSection />
      </section>
      {/* identity frontend: GET/PUT /auth/sso/admin/entra needs planning.admin */}
      {can("planning.admin") ? (
        <section id="sso" aria-label={t("sso.admin.tab")} className="scroll-mt-16">
          <SsoSettings />
        </section>
      ) : null}
      {/* AUX-11 (docs/design/v3/auth.md §9): the 2FA / passkey policy; GET/PUT /admin/auth/mfa-policy needs setup.authentication */}
      {can("setup.authentication") ? (
        <section id="signin-security" aria-label={t("auth.policy.title")} className="scroll-mt-16">
          <SigninSecuritySettings />
        </section>
      ) : null}
      {/* security follow-up wave3-sec2: the institution's security.txt contact; the card shows itself to administrators only */}
      <section id="security-contact" aria-label={t("settings.securityContact.title")} className="scroll-mt-16 empty:hidden">
        <SecurityContactCard />
      </section>
    </SettleStack>
  );
}

function LdapSection() {
  const { t } = useI18n();
  const q = useLdapSettings();
  if (q.isLoading)
    return (
      <div className="flex flex-col gap-6">
        <p className="type-callout text-label-2">{t("crbs.ldap.lead")}</p>
        <SettlingCard rows={8} data-testid="ldap-loading" />
      </div>
    );
  if (!q.data) return <Alert tone="error">{bookingErrorMessage(crbsError(q.error), t)}</Alert>;
  return <LdapForm key={JSON.stringify(q.data)} data={q.data} />;
}

/** One plain sentence with the next step; the directory's own text (codes, English) only on request. */
function LdapTestReason({ errors }: { errors: string[] }) {
  const { t } = useI18n();
  const reason = ldapTestText(errors);
  if (!reason) return null;
  return (
    <>
      <p>{t(reason.key)}</p>
      <details className="mt-1" data-testid="ldap-test-details">
        <summary className="flex w-fit cursor-pointer items-center rounded-sm type-footnote underline underline-offset-4 pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-(--focus)">{t("common.details")}</summary>
        <p lang="en" className="mt-1 font-mono type-footnote [overflow-wrap:anywhere]">
          {reason.raw}
        </p>
      </details>
    </>
  );
}

const TEXT_FIELDS: { k: keyof LdapSettings; label: MessageKey; hint?: MessageKey; mono?: boolean }[] = [
  { k: "server", label: "crbs.ldap.server", hint: "crbs.ldap.serverHint" },
  { k: "bind_dn_format", label: "crbs.ldap.bindDn", hint: "crbs.ldap.bindDnHint", mono: true },
  { k: "base_dn", label: "crbs.ldap.baseDn", mono: true },
  { k: "search_filter", label: "crbs.ldap.filter", hint: "crbs.ldap.filterHint", mono: true },
  { k: "attr_firstname", label: "crbs.ldap.attrFirst", mono: true },
  { k: "attr_lastname", label: "crbs.ldap.attrLast", mono: true },
  { k: "attr_displayname", label: "crbs.ldap.attrDisplay", hint: "crbs.ldap.attrHint", mono: true },
  { k: "attr_email", label: "crbs.ldap.attrEmail", mono: true },
];

function LdapForm({ data }: { data: LdapSettings }) {
  const { t } = useI18n();
  const { can } = usePermissions();
  const roles = useRoles(can("setup.roles"));
  const departments = useDepartments();
  const [d, setD] = useState<Partial<LdapSettings>>({});
  const v = { ...data, ...d };
  const set = <K extends keyof LdapSettings>(k: K, val: LdapSettings[K]) => setD((p) => ({ ...p, [k]: val }));
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [result, setResult] = useState<LdapTestOut | null>(null);
  const save = useCrbsMutation(() => crbs.org.putLdap(d), [["crbs", "ldap"], ["crbs", "org-public"]]);
  const test = useCrbsMutation(() => crbs.org.testLdap({ username: user, password: pass, settings: d }));
  return (
    <div className="flex flex-col gap-6">
      <p className="type-callout text-label-2">{t("crbs.ldap.lead")}</p>
      <Card className="gap-0 px-4 py-1" data-tour="admin-sso">
        <FieldRow label={t("crbs.ldap.enabled")} hint={t("crbs.ldap.enabledHint")} htmlFor="ldap-on">
          <Switch id="ldap-on" checked={v.enabled} onCheckedChange={(x) => set("enabled", x)} />
        </FieldRow>
        <FieldRow label={t("crbs.ldap.create")} hint={t("crbs.ldap.createHint")} htmlFor="ldap-create" className="hairline-t">
          <Switch id="ldap-create" checked={v.create_users} onCheckedChange={(x) => set("create_users", x)} />
        </FieldRow>
        <FieldRow label={t("crbs.ldap.port")} htmlFor="ldap-port" className="hairline-t">
          <Input id="ldap-port" type="number" className="w-24" value={v.port ?? ""} onChange={(e) => set("port", e.target.value ? Number(e.target.value) : null)} />
          <SelectField aria-label={t("crbs.ldap.version")} className="w-28" value={String(v.version ?? 3)} onChange={(e) => set("version", Number(e.target.value))}>
            <option value="3">LDAPv3</option>
            <option value="2">LDAPv2</option>
          </SelectField>
        </FieldRow>
        <FieldRow label={t("crbs.ldap.tls")} htmlFor="ldap-tls" className="hairline-t">
          <Switch id="ldap-tls" checked={v.use_tls} onCheckedChange={(x) => set("use_tls", x)} />
        </FieldRow>
        <FieldRow label={t("crbs.ldap.ignoreCert")} hint={t("crbs.ldap.ignoreCertHint")} htmlFor="ldap-ign" className="hairline-t">
          <Switch id="ldap-ign" checked={v.ignore_cert} onCheckedChange={(x) => set("ignore_cert", x)} />
        </FieldRow>
        {TEXT_FIELDS.map((f) => (
          <FieldRow key={f.k} label={t(f.label)} hint={f.hint ? t(f.hint) : undefined} htmlFor={`ldap-${f.k}`} className="hairline-t">
            <Input id={`ldap-${f.k}`} className={f.mono ? "w-80 font-mono" : "w-80"} value={String(v[f.k] ?? "")} onChange={(e) => set(f.k, e.target.value as never)} />
          </FieldRow>
        ))}
        <FieldRow label={t("crbs.ldap.defaultRole")} hint={t("crbs.ldap.defaultRoleHint")} htmlFor="ldap-role" className="hairline-t">
          <SelectField id="ldap-role" className="w-56" value={v.default_role_id ?? ""} onChange={(e) => set("default_role_id", e.target.value ? Number(e.target.value) : null)}>
            <option value="">{t("crbs.users.noRole")}</option>
            {(roles.data ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {roleLabel(t, r)}
              </option>
            ))}
          </SelectField>
        </FieldRow>
        <FieldRow label={t("crbs.ldap.defaultDept")} htmlFor="ldap-dept" className="hairline-t">
          <SelectField id="ldap-dept" className="w-56" value={v.default_department_id ?? ""} onChange={(e) => set("default_department_id", e.target.value ? Number(e.target.value) : null)}>
            <option value="">{t("crbs.book.departmentNone")}</option>
            {(departments.data ?? []).map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </SelectField>
        </FieldRow>
      </Card>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <div className="flex justify-end">
        <Button disabled={!Object.keys(d).length} busy={save.isPending} onClick={() => save.mutate(undefined, { onSuccess: () => (toast.success(t("crbs.common.saved")), setD({})), onError: (e) => setError(bookingErrorMessage(crbsError(e), t)) })}>
          <BusyLabel busy={save.isPending} label={t("busy.saving")}>
          {t("crbs.common.save")}</BusyLabel>
        </Button>
      </div>
      <section aria-labelledby="ldap-test" className="flex flex-col gap-3">
        <SectionTitle id="ldap-test">{t("crbs.ldap.test")}</SectionTitle>
        <p className="type-callout text-label-2">{t("crbs.ldap.testHint")}</p>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setResult(null);
            test.mutate(undefined, { onSuccess: setResult, onError: (err) => setError(bookingErrorMessage(crbsError(err), t)) });
          }}
        >
          <Field label={t("crbs.users.username")} htmlFor="ldap-tu">
            <Input id="ldap-tu" autoComplete="off" value={user} onChange={(e) => setUser(e.target.value)} />
          </Field>
          <Field label={t("crbs.users.password")} htmlFor="ldap-tp">
            <Input id="ldap-tp" type="password" autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)} />
          </Field>
          <Button type="submit" variant="outline" disabled={!user || !pass} busy={test.isPending}>
            <BusyLabel busy={test.isPending} label={t("busy.checking")} icon={<PlugZap aria-hidden />}>
            {t("crbs.ldap.runTest")}</BusyLabel>
          </Button>
        </form>
        {result ? (
          <Alert tone={result.ok ? "success" : "error"} title={result.ok ? t("crbs.ldap.ok") : result.connection_error ? t("crbs.ldap.unreachable") : t("crbs.ldap.failed")}>
            <LdapTestReason errors={result.errors} />
            {result.mapped && Object.keys(result.mapped).length ? (
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 type-footnote">
                {Object.entries(result.mapped).map(([k, val]) => (
                  <div key={k} className="contents">
                    <dt className="font-medium">{k}</dt>
                    <dd>{String(val ?? "")}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </Alert>
        ) : null}
      </section>
    </div>
  );
}
