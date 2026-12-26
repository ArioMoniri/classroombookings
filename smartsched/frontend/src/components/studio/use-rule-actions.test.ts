/** e2e T-R1-46: "Kural eklendi" came only after the rules, every class and the summary had been read again. */
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api/endpoints";
import { useRuleActions } from "./use-rule-actions";

const studio = vi.hoisted(() => ({ record: vi.fn(), refresh: vi.fn() }));
vi.mock("./studio-context", () => ({ useStudio: () => ({ termId: 1, local: {}, dispatch: vi.fn(), refresh: studio.refresh, store: { getState: () => ({ record: studio.record }) } }) }));
vi.mock("@/lib/i18n/provider", () => ({ useI18n: () => ({ t: (k: string) => k }) }));

afterEach(() => vi.restoreAllMocks());
const rule = { kind: "day_window", params: { latest: 11 }, hardness: "soft" as const, weight: 1, nl_text: "17:30'dan sonra ders olmasın" };

describe("useRuleActions().create", () => {
  it("wait: false answers with the save, while the lists still reload; the undo is there already", async () => {
    vi.spyOn(api.constraints, "create").mockResolvedValue({ id: 86 } as Awaited<ReturnType<typeof api.constraints.create>>);
    studio.refresh.mockReturnValue(new Promise(() => undefined)); // the reload never ends
    const { result } = renderHook(() => useRuleActions());
    await expect(result.current.create(rule, undefined, { wait: false })).resolves.toBe(86);
    expect(studio.refresh).toHaveBeenCalledWith(["rules", "classes", "summary"]);
    expect(studio.record).toHaveBeenCalledOnce();
  });
  it("by default waits for the lists (the policy switches show them)", async () => {
    vi.spyOn(api.constraints, "create").mockResolvedValue({ id: 87 } as Awaited<ReturnType<typeof api.constraints.create>>);
    let done = () => undefined as void;
    studio.refresh.mockReturnValue(new Promise<void>((ok) => (done = ok)));
    const { result } = renderHook(() => useRuleActions());
    let id = 0;
    const p = result.current.create(rule).then((x) => (id = x));
    await new Promise((ok) => setTimeout(ok, 20));
    expect(id).toBe(0);
    done();
    await p;
    expect(id).toBe(87);
  });
});
