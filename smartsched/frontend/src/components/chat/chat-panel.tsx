"use client";

import { useQueryClient } from "@tanstack/react-query";
import { MessageSquareText, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AiNotice } from "@/components/admin/ai/ai-kit";
import { AiUsageBanner } from "@/components/admin/ai/my-ai-usage";
import { roomLabel } from "@/components/runs/diagnosis-format";
import { DiffTable, type DiffTableRow } from "@/components/ui/beautifului/diff-table";
import { PromptComposer } from "@/components/ui/beautifului/prompt-composer";
import { focusAfter } from "@/components/bookings/focus-after";
import { MicButton } from "@/components/voice";
import { Button } from "@/components/ui/button";
import { useChat, useSendChat, useSettings, useUndoProposal } from "@/lib/api/hooks";
import type { ChatMessage, ChatProposal } from "@/lib/api/schemas";
import { usePermissions } from "@/lib/api/shell-extra";
import { qk } from "@/lib/api/hooks";
import { aiKeys } from "@/lib/api/ai-admin";
import { BusyGlyph } from "@/components/ui/busy-label";
import { HttpError } from "@/lib/api/client";
import { INITIAL_STREAM, streamChat, streamReducer, type StreamState } from "./chat-stream";
import { applyEdited, type Scope } from "./diff-edits";
import { useI18n } from "@/lib/i18n/provider";
import { useReduce } from "@/lib/motion";
import { PERIODS, dayName } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/ui";
import { pairLang } from "@/lib/i18n";

type NotConfigured = { tr: string; en: string; href: string };

/** The coded 409 of `POST /runs/{id}/chat` (`ai_not_configured`), from an HttpError's body (`{detail: {...}}`) or
 * the detail itself: both texts and where an admin fixes it. `null` for any other error. */
export function notConfiguredOf(body: unknown): NotConfigured | null {
  const outer = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  const d = outer && outer.detail && typeof outer.detail === "object" ? (outer.detail as Record<string, unknown>) : outer;
  if (!d || d.code !== "ai_not_configured") return null;
  const en = typeof d.message_en === "string" ? d.message_en : "";
  const tr = typeof d.message_tr === "string" ? d.message_tr : en;
  return { tr, en, href: typeof d.fix_href === "string" ? d.fix_href : "/admin/ai" };
}

const STARTERS = { tr: ["BME 419'u A 204'e taşı", "MAT 112'yi salı öğleden sonraya al", "İkinci öğretim B blokta kalsın"], en: ["Move BME 419 to A 204", "Move MAT 112 to Tuesday afternoon", "Keep evening classes in building B"] };

type Slot = ChatProposal["moves"][number]["from"];

function useSlot() {
  const { locale } = useI18n();
  return (s: Slot) => `${roomLabel(s.room)} · ${dayName(s.day, locale, "short")} ${PERIODS[s.start_period - 1]?.start ?? ""}–${PERIODS[s.end_period - 1]?.end ?? ""}`;
}

/** Proposed changes as a beautifului DiffTable: each move is a row the planner can untick before applying. */
export function ProposalDiff({ runId, proposal }: { runId: number; proposal: ChatProposal }) {
  const { t, n } = useI18n();
  const router = useRouter();
  const qc = useQueryClient();
  const undo = useUndoProposal(runId);
  const slot = useSlot();
  const setHighlight = useUiStore((s) => s.setHighlightAssignmentIds);
  const setChanged = useUiStore((s) => s.setChangedAssignmentIds);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const ids = proposal.moves.map((m) => m.assignment_id);
  // the planner's choices before applying: keep the new time in the request; term data vs this run only
  const [updateRequest, setUpdateRequest] = useState<Set<number>>(() => new Set(proposal.moves.filter((m) => m.update_request).map((m) => m.assignment_id)));
  const [scopes, setScopes] = useState<Record<number, Scope>>(() => Object.fromEntries(proposal.section_edits.map((e) => [e.index, e.scope])));
  const rows: DiffTableRow[] = proposal.moves.map((m) => ({
    key: String(m.assignment_id),
    change: "added",
    cells: [m.label, <span key="from" className="line-through decoration-label-3">{slot(m.from)}</span>, slot(m.to)],
    label: t("glass.chat.moveLabel", { label: m.label, from: slot(m.from), to: slot(m.to) }),
  }));
  useEffect(() => {
    // stable ids for the recording pipeline (the vendored DiffTable has no test-id props)
    wrapRef.current?.querySelector<HTMLElement>('[data-slot="diff-table"] [data-slot="button"]')?.setAttribute("data-testid", "chat-apply");
  });
  const apply = async (keys: string[]) => {
    setBusy(true);
    try {
      const res = await applyEdited(runId, proposal.id, { keep: new Set(keys.map(Number)), updateRequest, scopes });
      await qc.invalidateQueries({ queryKey: ["chat", runId] });
      void qc.invalidateQueries({ queryKey: ["runs"] });
      void qc.invalidateQueries({ queryKey: ["grid", runId] });
      setChanged(keys.map(Number));
      setTimeout(() => setChanged([]), 4000);
      toast.success(t("glass.chat.applied", { n: n(keys.length) }), {
        action: { label: t("common.undo"), onClick: () => void undo.mutateAsync().then(() => { toast(t("chat.undoneToast")); router.push(`/runs/${runId}`); }) },
        duration: 8000,
      });
      if (res.child_run_id) router.push(`/runs/${res.child_run_id}`);
    } catch {
      toast.error(t("glass.chat.applyFailed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div ref={wrapRef} className="mt-2 w-full space-y-2" data-testid="proposal-card" onMouseEnter={() => setHighlight(ids)} onMouseLeave={() => setHighlight([])} aria-busy={busy}>
      {rows.length ? (
        <DiffTable
          // inside the glass chat panel: a well, not a second glass (G2 / A8)
          className="![background:var(--fill-3)] ![backdrop-filter:none] ![-webkit-backdrop-filter:none] !edge-hairline"
          title={proposal.summary || t("chat.proposal")}
          columns={[
            { key: "class", label: t("glass.chat.colClass"), width: "28%" },
            { key: "from", label: t("glass.chat.colFrom") },
            { key: "to", label: t("glass.chat.colTo") },
          ]}
          rows={rows}
          applied={proposal.applied}
          onApply={(keys) => void apply(keys)}
          labels={{
            hint: t("glass.chat.diffHint"),
            include: t("glass.chat.colInclude"),
            summary: (_r, a) => t("glass.chat.diffSummary", { n: n(a) }),
            apply: (c) => t("glass.chat.applyN", { n: n(c) }),
            applied: (c) => t("glass.chat.appliedN", { n: n(c) }),
          }}
        />
      ) : null}
      {!proposal.applied && (proposal.moves.length || proposal.section_edits.length) ? (
        <fieldset className="space-y-1.5 rounded-xl bg-fill-3 px-3 py-2 type-footnote edge-hairline" disabled={busy} data-testid="diff-edits">
          <legend className="sr-only">{t("glass.chat.editsTitle")}</legend>
          {proposal.moves.map((m) => (
            <label key={m.assignment_id} className="flex items-start gap-2 pointer-coarse:min-h-11">
              <input
                type="checkbox"
                className="mt-0.5 accent-(--accent)"
                checked={updateRequest.has(m.assignment_id)}
                onChange={(e) =>
                  setUpdateRequest((s) => {
                    const next = new Set(s);
                    if (e.target.checked) next.add(m.assignment_id);
                    else next.delete(m.assignment_id);
                    return next;
                  })
                }
                data-testid="diff-update-request"
              />
              <span>{t("glass.chat.updateRequest", { label: m.label })}</span>
            </label>
          ))}
          {proposal.section_edits.map((e) => (
            <div key={e.index} className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={`${t(`glass.chat.op.${e.op}`)}: ${e.label}`}>
              <span className="min-w-0 flex-1">{t(`glass.chat.op.${e.op}`)}: {e.label}</span>
              {(["term", "run"] as const).map((sc) => (
                <label key={sc} className="inline-flex items-center gap-1 pointer-coarse:min-h-11">
                  <input type="radio" name={`scope-${proposal.id}-${e.index}`} className="accent-(--accent)" checked={scopes[e.index] === sc} onChange={() => setScopes((x) => ({ ...x, [e.index]: sc }))} data-testid={`diff-scope-${sc}`} />
                  {sc === "term" ? t("glass.chat.scopeTerm") : t("glass.chat.scopeRun")}
                </label>
              ))}
            </div>
          ))}
        </fieldset>
      ) : null}
      {proposal.constraints.length ? (
        <ul className="rounded-xl bg-fill-3 px-3 py-2 type-footnote edge-hairline">
          {proposal.constraints.map((c, i) => (
            <li key={i} className="py-0.5 text-label-1">
              {c.nl_text} <span className="text-label-3">· {c.hardness === "hard" ? t("glass.report.must") : t("glass.report.try")}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {proposal.notes.length ? (
        <ul className="space-y-0.5 px-1 type-footnote text-label-3">
          {proposal.notes.map((note, i) => (
            <li key={i}>{note}</li>
          ))}
        </ul>
      ) : null}
      {proposal.applied ? (
        <Button size="sm" variant="ghost" onClick={() => void undo.mutateAsync().then(() => toast(t("chat.undoneToast")))} disabled={undo.isPending} data-testid="proposal-undo">
          <Undo2 /> {t("chat.undo")}
        </Button>
      ) : !rows.length && proposal.constraints.length ? (
        <Button size="sm" onClick={() => void apply([])} disabled={busy} data-testid="chat-apply">
          {t("glass.chat.applyRules")}
        </Button>
      ) : null}
    </div>
  );
}

function Message({ m, runId }: { m: ChatMessage; runId: number }) {
  const mine = m.role === "user";
  return (
    <div className={cn("flex flex-col gap-1", mine ? "items-end" : "items-start")}>
      <div className={cn("max-w-[92%] type-callout leading-5 whitespace-pre-wrap", mine ? "rounded-2xl rounded-br-md bg-fill-1 px-3 py-2 text-label-1" : m.role === "system" ? "text-label-3 italic" : "text-label-1")}>{m.content}</div>
      {m.proposal ? <ProposalDiff runId={runId} proposal={m.proposal} /> : null}
    </div>
  );
}

/** The streamed turn: tokens appended as they arrive (no typing animation, so nothing to reduce), each tool call
 * shown as pending and then its result. */
function LiveTurn({ user, s }: { user: string; s: StreamState }) {
  const { t } = useI18n();
  return (
    <>
      <div className="flex flex-col items-end gap-1">
        <div className="max-w-[92%] rounded-2xl rounded-br-md bg-fill-1 px-3 py-2 type-callout leading-5 whitespace-pre-wrap text-label-1">{user}</div>
      </div>
      <div className="flex flex-col items-start gap-1" data-testid="chat-live">
        {s.tools.length ? (
          <ul className="space-y-0.5 type-footnote text-label-2" data-testid="chat-tools">
            {s.tools.map((tool, i) => (
              <li key={`${tool.name}-${i}`} className="flex items-center gap-1.5" data-state={tool.state}>
                {tool.state === "pending" ? <BusyGlyph className="size-3" /> : <span aria-hidden>{tool.state === "ok" ? "✓" : "✕"}</span>}
                {t(tool.state === "pending" ? "glass.chat.toolPending" : tool.state === "ok" ? "glass.chat.toolDone" : "glass.chat.toolFailed", { name: tool.name.replace(/_/g, " ") })}
              </li>
            ))}
          </ul>
        ) : null}
        {s.text ? <div className="max-w-[92%] type-callout leading-5 whitespace-pre-wrap text-label-1">{s.text}</div> : null}
      </div>
    </>
  );
}

/** "Thinking" label: one looping indicator of real ongoing work (pattern §17); static under reduced motion. */
function Thinking() {
  const { t } = useI18n();
  const reduce = useReduce();
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <p role="status" className={cn("type-callout text-label-2", !reduce && "animate-pulse")}>
      {t("chat.thinking")}
      {secs >= 5 ? <span className="ml-1 text-label-3 tabular-nums">{t("glass.chat.elapsed", { s: secs })}</span> : null}
    </p>
  );
}

export function ChatPanel({ runId, className, prefill = null }: { runId: number; className?: string; /** HX-06 `?chat=`: the composer's draft, never sent by itself */ prefill?: string | null }) {
  const { t, locale } = useI18n();
  const chat = useChat(runId);
  const send = useSendChat(runId, locale === "en" ? "en" : "tr");
  const { can } = usePermissions();
  // HX12B-F06: only an admin may read the settings; a planner's run page asked anyway and toasted "yetkiniz yok"
  const settings = useSettings({ peek: true, enabled: can("planning.admin") });
  const listRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const messages = chat.data?.messages ?? [];
  // the turn being streamed: the planner's message and the reply as it arrives (POST /chat/stream)
  const [live, setLive] = useState<{ user: string; s: StreamState } | null>(null);
  const streaming = live !== null;
  const noKey = settings.data ? !settings.data.anthropic_api_key_masked : false;
  // a 409 `ai_not_configured` (app/api/v1/chat.not_configured): which provider / switch is missing, in the user's
  // language, kept as a banner above the composer; an admin gets the link to the readiness list on /admin/ai
  const [notConfigured, setNotConfigured] = useState<NotConfigured | null>(null);
  const isAdmin = can(["planning.admin", "setup.settings"]);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight });
  }, [messages.length, send.isPending, live?.s.text, live?.s.tools.length]);
  useEffect(() => {
    const root = composerRef.current;
    root?.querySelector("textarea")?.setAttribute("data-testid", "chat-input");
    root?.querySelector(`button[aria-label="${CSS.escape(t("chat.send"))}"]`)?.setAttribute("data-testid", "chat-send");
  });
  // the composer is disabled while a reply streams, so the browser drops focus to <body>: once the turn is over and
  // the box is enabled again, focus goes back to it (focus never stays on <body>; e2e 2026-10-18, vo-mounts 1)
  const busyTurn = noKey || send.isPending || streaming;
  const refocus = useRef(false);
  useEffect(() => {
    if (busyTurn || !refocus.current) return;
    refocus.current = false;
    const box = composerRef.current?.querySelector("textarea");
    const a = document.activeElement;
    if (box && (!a || a === document.body || !a.isConnected || a === listRef.current)) box.focus();
    // the list re-renders as the finished turn replaces the live one: watch a moment longer (any key / tap ends it)
    const id = box?.id || (box ? (box.id = `chat-box-${runId}`) : "");
    if (id) focusAfter([`#${CSS.escape(id)}`], 0, 1500);
  }, [busyTurn, runId]);
  const lang = locale === "en" ? "en" : "tr";
  const qc = useQueryClient();
  // F-VO-2: a refused or failed turn puts the text back in the box ("Metniniz duruyor")
  const [restore, setRestore] = useState<{ text: string; seq: number } | null>(null);
  const keepText = (msg: string) => setRestore((r) => ({ text: msg, seq: (r?.seq ?? 0) + 1 }));
  const submit = async (msg: string) => {
    refocus.current = true;
    // the composer is about to be disabled: hold focus on the conversation (tabIndex -1) while the reply streams
    if (composerRef.current?.contains(document.activeElement)) listRef.current?.focus({ preventScroll: true });
    let last = INITIAL_STREAM;
    let started = false;
    setLive({ user: msg, s: INITIAL_STREAM });
    try {
      await streamChat(runId, msg, lang, (e) => {
        started = true;
        last = streamReducer(last, e);
        const s = last;
        setLive((l) => (l ? { ...l, s } : l));
      });
      if (last.error) {
        const e = last.error;
        toast.error(t("glass.chat.sendFailed"), { description: lang === "tr" ? e.messageTr : (e.messageEn ?? e.detail) });
        keepText(msg);
      }
      await qc.invalidateQueries({ queryKey: qk.chat(runId) });
      void qc.invalidateQueries({ queryKey: aiKeys.me }); // the near / at-limit banner follows this turn's tokens
    } catch (err) {
      // F-VO-2: the server refused the turn before streaming (422 guardrail, 429 limit, 409 transfer basis, 400): that
      // is the answer, not a stream that could not start; say why in the user's words and keep the text
      const refusal = !started && err instanceof HttpError && err.status >= 400 && err.status < 500 && err.status !== 404 && err.status !== 405;
      if (refusal) {
        const e = streamReducer(INITIAL_STREAM, { event: "error", data: { status: err.status, detail: (err.detail as { detail?: unknown } | undefined)?.detail ?? err.message } }).error!;
        const nc = notConfiguredOf(err.detail);
        if (nc) setNotConfigured(nc);
        toast.error(nc ? t("glass.chat.notConfigured") : t("glass.chat.sendFailed"), { description: lang === "tr" ? (e.messageTr ?? err.messageTr ?? undefined) : (e.messageEn ?? e.detail) });
        keepText(msg);
        return;
      }
      if (!started) {
        // the stream could not start (proxy without streaming, older backend): the non-streaming call
        setLive(null);
        try {
          await send.mutateAsync(msg);
        } catch (e2) {
          const nc = e2 instanceof HttpError ? notConfiguredOf(e2.detail) : null;
          if (nc) setNotConfigured(nc);
          toast.error(nc ? t("glass.chat.notConfigured") : noKey ? t("glass.chat.noKeyToast") : t("glass.chat.sendFailed"), nc ? { description: lang === "tr" ? nc.tr : nc.en } : undefined);
          keepText(msg);
        }
        return;
      }
      toast.error(t("glass.chat.sendFailed"));
      keepText(msg);
      await qc.invalidateQueries({ queryKey: qk.chat(runId) });
    } finally {
      setLive(null);
    }
  };
  return (
    <section className={cn("glass-regular flex min-h-0 flex-col overflow-hidden rounded-2xl", className)} data-glass="regular" data-testid="chat-panel" aria-label={t("chat.title")}>
      <div className="flex items-center gap-2 px-4 py-3 hairline-b">
        <MessageSquareText className="size-4 text-label-2" aria-hidden />
        <h2 className="type-headline text-label-1">{t("chat.title")}</h2>
        {!noKey && settings.data ? <span className="ml-auto truncate type-caption text-label-3">{settings.data.anthropic_model}</span> : null}
      </div>
      {/* aria-busy while a reply streams: the polite region announces the finished reply, not every token */}
      <div ref={listRef} tabIndex={-1} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3 outline-hidden" aria-live="polite" aria-busy={send.isPending || streaming}>
        {messages.length === 0 ? <p className="type-callout text-label-2">{t("chat.empty")}</p> : null}
        {messages.map((m) => (
          <Message key={m.id} m={m} runId={runId} />
        ))}
        {live ? <LiveTurn user={live.user} s={live.s} /> : null}
        {send.isPending || (live && !live.s.text && !live.s.tools.length) ? <Thinking /> : null}
      </div>
      <div ref={composerRef} className="p-3 hairline-t">
        <AiUsageBanner />
        {notConfigured ? (
          <p className="mb-2 type-footnote text-status-warning-fg" role="status" data-testid="chat-not-configured">
            {lang === "tr" ? notConfigured.tr : notConfigured.en}{" "}
            {isAdmin ? (
              <Link href={notConfigured.href} className="font-medium text-tint-text hover:underline">
                {t("glass.chat.openAdmin")}
              </Link>
            ) : (
              t("glass.chat.askAdmin")
            )}
          </p>
        ) : noKey ? (
          <p className="mb-2 type-footnote text-status-warning-fg" data-testid="chat-no-key">
            {t("glass.chat.noKey")}{" "}
            {isAdmin ? (
              <Link href="/admin/ai" className="font-medium text-tint-text hover:underline">
                {t("glass.chat.openAdmin")}
              </Link>
            ) : (
              t("glass.chat.askAdmin")
            )}
          </p>
        ) : null}
        <PromptComposer
          className="[&_.glass-thick]:![backdrop-filter:none] [&_.glass-thick]:![-webkit-backdrop-filter:none]"
          onSend={(text) => void submit(text)}
          disabled={noKey || send.isPending || streaming}
          placeholder={t("chat.placeholder")}
          label={t("chat.placeholder")}
          sendLabel={t("chat.send")}
          suggestionsLabel={t("glass.chat.suggestions")}
          suggestions={messages.length === 0 && !noKey ? STARTERS[pairLang(locale)] : undefined}
          leading={<MicButton target="chat" disabled={noKey || send.isPending || streaming} />}
          initialDraft={prefill ?? ""}
          restore={restore}
        />
        <AiNotice feature="chat" className="mt-2" />
      </div>
    </section>
  );
}
