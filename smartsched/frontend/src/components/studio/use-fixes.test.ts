import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { api } from "@/lib/api/endpoints";
import type { ClassRow, Draft, Fix, PrecheckItem } from "@/lib/api/studio-schemas";
import { classChange, fixScopeKey, useApplyFix } from "./use-fixes";
import { localFromDraft } from "./studio-reducer";

const studio = vi.hoisted(() => ({ ctx: {} as Record<string, unknown> }));
vi.mock("./studio-context", () => ({ useStudio: () => studio.ctx }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("pre-check fixes (Review follow-ups: version guard, applied.scope)", () => {
  it("sends the draft version the fix was chosen on, so a stale draft answers 409", async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    await api.studio.applyFix(3, "COURSE", "item-1", "exclude", { version: 17 }).catch(() => undefined);
    expect(bodies[0]).toEqual({ item_id: "item-1", option: "exclude", version: 17, write_through: false, confirm: false });
  });

  it("sends the version of the fresh pre-check when the fix is done again after an undo", async () => {
    const item = { id: "item-1" } as PrecheckItem;
    const fix = { option: "exclude", label: { tr: "Dışarıda bırak", en: "Leave out" }, action: { type: "exclude", payload: {} } } as unknown as Fix;
    const draft = { scope: { horizon: "term" }, excluded_event_ids: [], pins: [], disabled_builtin_kinds: [], disabled_rule_ids: [], rule_overrides: {}, params: {} } as unknown as Draft;
    let redo: (() => Promise<void>) | undefined;
    const state = {
      studio: { local: localFromDraft(draft), server: { version: 17 } },
      setPrecheck: vi.fn(),
    };
    const record = (_label: string, _undo: unknown, _where: unknown, more: { redo: () => Promise<void> }) => {
      redo = more.redo;
    };
    studio.ctx = { termId: 3, kind: "COURSE", store: { getState: () => state }, dispatch: vi.fn(), flush: vi.fn(), refresh: vi.fn(), classes: [], record };
    const applied = vi.spyOn(api.studio, "applyFix").mockResolvedValue({ applied: { scope: "draft" }, draft, precheck: {} } as never);
    vi.spyOn(api.studio, "precheck").mockResolvedValue({ version: 21, items: [item] } as never);
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: new QueryClient() }, children);
    const { result } = renderHook(() => useApplyFix(), { wrapper });
    await act(async () => void (await result.current.apply(item, fix)));
    await act(async () => void (await redo?.()));
    expect(applied.mock.calls.map((c) => c[4])).toEqual([{ version: 17 }, { version: 21 }]);
  });

  it("names where the fix landed: this draft or the term's data", () => {
    expect(fixScopeKey({ scope: "draft" })).toBe("studio.check.scopeDraft");
    expect(fixScopeKey({ scope: "term" })).toBe("studio.check.scopeTerm");
    expect(fixScopeKey({})).toBe("studio.check.scopeDraft");
  });

  it("offers the term's data only what the fix changed on classes, never an unlock (L320)", () => {
    const rows = [{ id: 1 }, { id: 2 }, { id: 3 }] as ClassRow[];
    const fix = (type: string, payload: Record<string, unknown>) => ({ option: "x", label: { tr: "x", en: "x" }, action: { type, payload } }) as unknown as Fix;
    expect(classChange(fix("meeting_update", { request_ids: [1, 3], patch: { enrolment: 40, locked: false } }), rows)).toEqual({ rows: [rows[0], rows[2]], patch: { enrolment: 40 } });
    expect(classChange(fix("meeting_update", { request_ids: [1], patch: { locked: false } }), rows)).toBeNull();
    expect(classChange(fix("exam_update", { request_ids: [2], patch: { requested_room_count: 3 } }), rows)).toEqual({ rows: [rows[1]], exam: { requested_room_count: 3 } });
    expect(classChange(fix("exam_update", { request_ids: [2], patch: { status: "PARSED" } }), rows)).toBeNull();
    expect(classChange(fix("exclude", { request_ids: [1] }), rows)).toBeNull();
  });
});
