import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/endpoints";
import type { ClassRow, Fix } from "@/lib/api/studio-schemas";
import { classChange, fixScopeKey } from "./use-fixes";

afterEach(() => vi.unstubAllGlobals());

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
