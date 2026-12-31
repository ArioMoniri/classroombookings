"use client";
/**
 * The organisation's Anthropic key, default model and AI policy (KVKK) as one card group. IA lane C
 * (docs/design/v3/ia-simplify-2026-12.md §3.3): formerly Ayarlar › Yapay zekâ (`/settings?tab=ai`, redirected).
 * Home: Kurulum › Yapay zekâ › Genel bakış (`/admin/ai#ai-key`, components/admin/ai/overview-tab.tsx), below the
 * readiness checklist; the integrations gallery's AI area links there.
 * Anchors: `ai-key`, `ai-model`, `ai-policy` (scroll-margin 64 px). Test ids unchanged: `save-key`, `save-model`,
 * `test-key`, `test-key-typed`, `api-key-masked`, `model-needs-key`, `ai-policy-confirm`.
 */
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { pageActionsCapsule } from "@/components/admin/kit";
import { SettleStack, SettlingCard } from "@/components/common/settle-stack";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { coarseHitArea } from "@/components/ui/hit-area";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { refreshAi } from "@/lib/api/ai-admin";
import { HttpError } from "@/lib/api/client";
import { useSettings, useUpdateSettings } from "@/lib/api/hooks";
import { aiFailureKind, testAiKey, usePermissions } from "@/lib/api/shell-extra";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { AiPolicyCard } from "./ai-policy";

type KeyTest = { state: "untested" } | { state: "testing" } | { state: "ok"; model: string | null; which: "typed" | "stored" } | { state: "failed"; kind: ReturnType<typeof aiFailureKind>; which: "typed" | "stored" };

/** The status pill reflects the last backend test only: never "connected" unless the backend confirmed it. */
function KeyStatus({ test, hasKey }: { test: KeyTest; hasKey: boolean }) {
  const { t } = useI18n();
  if (test.state === "testing")
    return (
      <span role="status" className="inline-flex items-center gap-1.5 text-[12.5px] text-label-2">
        <Loader2 className="size-3.5 animate-spin" aria-hidden /> {t("settings.testing")}
      </span>
    );
  if (test.state === "ok") return <span role="status" data-testid="test-result"><StatusBadge kind="feasible" label={test.model ? t("glass.settings.keyOkModel", { model: test.model }) : t("glass.settings.keyOk")} /></span>;
  if (test.state === "failed") return <span role="status" data-testid="test-result"><StatusBadge kind="infeasible" label={t(`glass.settings.keyFail.${test.kind}`)} /></span>;
  return <span className="text-[12.5px] text-label-3">{hasKey ? t("glass.settings.keyUntested") : t("settings.noKey")}</span>;
}

/** HX12B-F14 (fix-h-2026-10-18): a model id as people read it: "claude-opus-5-5" → "Claude Opus 5.5"; other ids as they are. */
export function modelLabel(id: string): string {
  const m = /^claude-(opus|sonnet|haiku)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/i.exec(id.trim());
  if (!m) return id;
  const family = m[1]!.charAt(0).toUpperCase() + m[1]!.slice(1).toLowerCase();
  return `Claude ${family} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
}

export function AiCard() {
  const { t } = useI18n();
  const settings = useSettings();
  const update = useUpdateSettings();
  const qc = useQueryClient();
  const keyRef = useRef<HTMLInputElement>(null);
  const [replacing, setReplacing] = useState(false);
  const [show, setShow] = useState(false);
  const [localTest, setTest] = useState<KeyTest>({ state: "untested" });
  const [modelState, setModel] = useState<string | null>(null);
  const s = settings.data;
  const model = modelState ?? s?.anthropic_model ?? "";
  const masked = s?.anthropic_api_key_masked ?? null;
  const typing = !masked || replacing;
  // #253: a reload keeps the result of the last test of the stored key; what happens on this page comes first
  const stored = s?.anthropic_api_key_test ?? null;
  const test: KeyTest =
    localTest.state !== "untested" || typing || !stored ? localTest : stored.ok ? { state: "ok", model: null, which: "stored" } : { state: "failed", kind: aiFailureKind(stored.detail), which: "stored" };
  const runTest = async (which: "typed" | "stored") => {
    const typed = keyRef.current?.value.trim() ?? "";
    if (which === "typed" && !typed) return;
    setTest({ state: "testing" });
    try {
      const res = await testAiKey(which === "typed" ? { api_key: typed, model } : { model });
      setTest(res.ok ? { state: "ok", model: res.model ?? model, which } : { state: "failed", kind: aiFailureKind(res.detail), which });
    } catch (e) {
      setTest({ state: "failed", kind: e instanceof HttpError && e.status === 0 ? "network" : "other", which });
    }
    refreshAi(qc);
  };
  const saveKey = async () => {
    const value = keyRef.current?.value.trim() ?? "";
    if (!value) return;
    await update.mutateAsync({ anthropic_api_key: value });
    if (keyRef.current) keyRef.current.value = "";
    setReplacing(false);
    // a saved key is not a working key: keep a typed-key test result, otherwise ask for a test
    setTest((prev) => (prev.state === "ok" || prev.state === "failed" ? { ...prev, which: "stored" } : { state: "untested" }));
    refreshAi(qc); // the provider cards show the same key (#252)
    toast.success(t("settings.saved"));
  };
  const saveModelChoice = async () => {
    await update.mutateAsync({ anthropic_model: model });
    setTest({ state: "untested" });
    toast.success(t("settings.saved"));
  };
  const hint = (m: string) => (m.includes("opus") ? t("glass.settings.modelOpus") : m.includes("haiku") ? t("glass.settings.modelHaiku") : t("glass.settings.modelSonnet"));
  const saveModel = (
    <Button size="sm" className={cn("pointer-coarse:h-11", typing && "mt-3")} onClick={() => void saveModelChoice()} disabled={!s || model === s.anthropic_model || update.isPending} data-testid="save-model">{t("common.save")}</Button>
  );
  // before the answer it is not known whether a key is stored: no key form that a masked key then replaces
  if (settings.isLoading)
    return (
      <>
        <SettlingCard id="ai-key" className="scroll-mt-16" title={t("settings.apiKey")} description={t("settings.apiKeyHint")} rows={2} data-testid="ai-key-loading" />
        <SettlingCard id="ai-model" className="scroll-mt-16" title={t("settings.model")} description={t("glass.settings.modelHint")} rows={3} />
      </>
    );
  return (
    <>
      <Card id="ai-key" className="scroll-mt-16">
        <CardHeader>
          <CardTitle>{t("settings.apiKey")}</CardTitle>
          <CardDescription>{t("settings.apiKeyHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {!typing ? (
            <div className="flex flex-wrap items-center gap-2">
              <span aria-label={t("settings.apiKeyMasked", { tail: masked?.slice(-4) ?? "" })} className="rounded-lg bg-fill-3 px-3 py-1.5 font-mono text-[13px] shadow-[inset_0_0_0_1px_var(--hairline)]" data-testid="api-key-masked">{masked}</span>
              <Button size="sm" variant="outline" className="pointer-coarse:h-11" onClick={() => void runTest("stored")} disabled={test.state === "testing"} data-testid="test-key">
                {t("settings.test")}
              </Button>
              <Button size="sm" variant="ghost" className="pointer-coarse:h-11" onClick={() => setReplacing(true)}>{t("settings.replaceKey")}</Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-2">
              <div className="grid w-full flex-1 basis-full gap-1 sm:max-w-md sm:basis-auto">
                <Label htmlFor="api-key">{t("settings.apiKey")}</Label>
                <div className="relative">
                  <Input id="api-key" ref={keyRef} type={show ? "text" : "password"} placeholder="sk-ant-…" autoComplete="off" spellCheck={false} className="pr-11 font-mono" onChange={() => test.state !== "untested" && setTest({ state: "untested" })} />
                  <button type="button" aria-pressed={show} aria-label={show ? t("glass.auth.hidePassword") : t("glass.auth.showPassword")} onClick={() => setShow((v) => !v)} className={cn("absolute inset-y-0 right-0 flex w-11 items-center justify-center text-label-3 hover:text-label-1", coarseHitArea)}>{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
                </div>
              </div>
              <Button size="sm" variant="outline" className="pointer-coarse:h-11" onClick={() => void runTest("typed")} disabled={test.state === "testing"} data-testid="test-key-typed">{t("glass.settings.testFirst")}</Button>
              {/* MOBILE M-05 (mobile B fix 12): the key's save is the task while typing; below lg it sits in the capsule */}
              <div data-slot="page-actions" className={pageActionsCapsule}>
                <Button size="sm" className="pointer-coarse:h-11" onClick={() => void saveKey()} disabled={update.isPending} data-testid="save-key">{t("common.save")}</Button>
              </div>
              {masked ? <Button size="sm" variant="ghost" className="pointer-coarse:h-11" onClick={() => setReplacing(false)}>{t("settings.cancelReplace")}</Button> : null}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2" aria-live="polite">
            <KeyStatus test={test} hasKey={Boolean(masked)} />
            {test.state === "failed" ? <span className="text-[12px] text-label-2">{t(`glass.settings.keyFixHint.${test.kind}`)}</span> : null}
          </div>
        </CardContent>
      </Card>
      <Card id="ai-model" className="scroll-mt-16">
        <CardHeader>
          <CardTitle>{t("settings.model")}</CardTitle>
          <CardDescription>{t("glass.settings.modelHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          {/* UI/UX review §3: without a key the card held only a disabled Save */}
          {!masked ? (
            <p className="type-callout text-label-2" data-testid="model-needs-key">{t("settings.modelNeedsKey")}</p>
          ) : (
            <>
              <div role="radiogroup" aria-label={t("settings.model")}>
                {(s?.available_models ?? []).map((m) => (
                  <label key={m} className="flex cursor-pointer items-center gap-3 py-2.5 text-[13px] pointer-coarse:min-h-11 [&:not(:last-child)]:hairline-b">
                    <input type="radio" name="model" value={m} checked={model === m} onChange={() => setModel(m)} className="size-5 shrink-0 accent-(--accent)" />
                    <span className="min-w-0 flex-1">
                      {/* HX12B-F14: "Claude Opus 5.5", not the raw id "claude-opus-5-5" */}
                      <span className="block font-medium text-label-1" title={m}>{modelLabel(m)}</span>
                      <span className="block text-[12px] text-label-3">{hint(m)}</span>
                    </span>
                  </label>
                ))}
              </div>
              {/* the capsule holds one save: the key's while a key is typed, otherwise the model's */}
              {typing ? saveModel : <div data-slot="page-actions" className={cn(pageActionsCapsule, "mt-3")}>{saveModel}</div>}
            </>
          )}
        </CardContent>
      </Card>
    </>
  );
}

/** The three AI cards for people who may change the organisation's settings (planning.admin or setup.settings). */
export function AiSettingsCards() {
  const { can } = usePermissions();
  if (!can(["planning.admin", "setup.settings"])) return null;
  return (
    <SettleStack className="flex flex-col gap-5" data-testid="ai-settings">
      <AiCard />
      {/* the one AI-policy control: the council's council_ai_enabled setting is an alias of it (app/ai/policy.py) */}
      <div id="ai-policy" className="scroll-mt-16">
        <AiPolicyCard />
      </div>
    </SettleStack>
  );
}
