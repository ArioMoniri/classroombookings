import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { qk } from "@/lib/api/hooks";
import { DEFAULT_SLOT_DISPLAY } from "./slot-display";
import { parseOverride, resolveSlotDisplay, useSlotOverride } from "./slot-override";
import { useOrgSlotDisplay, useSlotDisplay } from "./use-slot-display";

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("a person's own slot display", () => {
  it("lies over the organisation's, only where a choice was made and allowed", () => {
    const own = { density: "compact" as const, phone: "quick" as const };
    expect(resolveSlotDisplay(DEFAULT_SLOT_DISPLAY, own)).toMatchObject({ density: "compact", default_view_phone: "quick", default_view_desktop: null, label: "both" });
    const fixed = { ...DEFAULT_SLOT_DISPLAY, user_override: false };
    expect(resolveSlotDisplay(fixed, own)).toBe(fixed);
    expect(resolveSlotDisplay(DEFAULT_SLOT_DISPLAY, {})).toBe(DEFAULT_SLOT_DISPLAY);
  });

  it("a damaged or unknown stored choice means none", () => {
    expect(parseOverride("{nope")).toEqual({});
    expect(parseOverride('{"density":"huge","phone":"grid_day"}')).toEqual({ density: undefined, desktop: undefined, phone: undefined });
  });

  it("belongs to one person, and the administrator's form still reads the organisation's values", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ density: "comfortable" }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const qc = new QueryClient();
    qc.setQueryData(qk.me, { id: 7 });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => ({ mine: useSlotDisplay(), org: useOrgSlotDisplay(), a: useSlotOverride(7), b: useSlotOverride(8) }), { wrapper });
    await waitFor(() => expect(result.current.mine.display.density).toBe("comfortable"));
    act(() => result.current.b.setOwn({ density: "standard" }));
    expect(result.current.mine.display.density).toBe("comfortable");
    act(() => result.current.a.setOwn({ density: "compact" }));
    expect(result.current.mine.display.density).toBe("compact");
    expect(result.current.org.display.density).toBe("comfortable");
    act(() => result.current.a.setOwn({ density: undefined }));
    expect(result.current.mine.display.density).toBe("comfortable");
    expect(fetchMock).toHaveBeenCalledTimes(1); // the person is never asked for on its own
  });
});
