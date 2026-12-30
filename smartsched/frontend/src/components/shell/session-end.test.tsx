// #303: the shell warns before the session ends, leaves once with the typed text kept, and brings the text back.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "@/lib/api/client";
import { I18nProvider } from "@/lib/i18n/provider";
import { noteSessionEnd, sessionEndsAt } from "@/lib/session-end";
import { clearUnsent, dropKept, unsentOf } from "@/lib/unsent-text";

const toast = vi.hoisted(() => ({ success: vi.fn(), warning: vi.fn(), error: vi.fn(), dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
import { nextWarning, SessionEnd, UnsentText } from "./session-end";

const MIN = 60_000;
let left = 8 * 3600;
let user = 7;
let alive = true;
let calls: string[] = [];
const assign = vi.fn();
const realLocation = window.location;

beforeEach(() => {
  left = 8 * 3600;
  user = 7;
  alive = true;
  calls = [];
  sessionStorage.clear();
  noteSessionEnd(null);
  assign.mockReset();
  Object.values(toast).forEach((f) => f.mockReset());
  Object.defineProperty(window, "location", { configurable: true, value: { ...realLocation, pathname: "/profile", search: "?tab=x", origin: "http://localhost", assign } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(`${init?.method ?? "GET"} ${url}`);
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
      if (!alive && url.includes("/api/v1/")) return json(401, { detail: "not signed in" });
      if (url.endsWith("/auth/me")) return json(200, { id: user, permissions: [], session_ends_in: left });
      if (url.endsWith("/auth/sessions")) return json(200, [{ id: 31, created_at: "2026-10-18T08:00:00", current: true }, { id: 32, created_at: "2026-10-18T08:00:00", current: false }]);
      return json(200, {});
    }),
  );
});
afterEach(() => {
  clearUnsent();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Object.defineProperty(window, "location", { configurable: true, value: realLocation });
});

function Page() {
  const [ext, setExt] = useState("12");
  return (
    <>
      <label htmlFor="pf-ext">Dahili</label>
      <input id="pf-ext" value={ext} onChange={(e) => setExt(e.target.value)} />
      <output data-testid="state">{ext}</output>
    </>
  );
}
const view = (page = true, locale: "tr" | "en" = "tr") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale={locale}>
        <UnsentText />
        <main id="main" tabIndex={-1}>
          {page ? <Page /> : null}
        </main>
        <SessionEnd />
      </I18nProvider>
    </QueryClientProvider>,
  );
/** `GET /auth/me` has answered and the shell knows whose page it is */
const known = async () => {
  await waitFor(() => expect(sessionEndsAt()).not.toBeNull());
  await act(async () => new Promise((r) => setTimeout(r, 20)));
};
const type = (text: string) => {
  screen.getByLabelText("Dahili").focus();
  fireEvent.input(screen.getByLabelText("Dahili"), { target: { value: text } });
};

describe("the warning", () => {
  it("comes five minutes ahead and again one minute ahead", () => {
    const now = 1_000_000;
    expect(nextWarning(now + 60 * MIN, now)).toBe(now + 55 * MIN);
    expect(nextWarning(now + 4 * MIN, now)).toBe(now + 3 * MIN);
    expect(nextWarning(now + MIN / 2, now)).toBeNull();
  });

  it("says when and that the text is kept; signing in again ends only this device's session", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    left = 6 * 60;
    view();
    await act(async () => vi.advanceTimersByTimeAsync(100));
    expect(toast.warning).not.toHaveBeenCalled();
    left = 5 * 60; // what the server says a minute later: the same end
    await act(async () => vi.advanceTimersByTimeAsync(MIN + 1000));
    expect(toast.warning).toHaveBeenCalledTimes(1);
    const [title, opts] = toast.warning.mock.calls[0] as [string, { description: string; duration: number; action: { label: string; onClick: () => void } }];
    expect(title).toBe("Oturumunuz yaklaşık 5 dakika içinde sona erecek");
    expect(opts.description).toContain("parolalar saklanmaz");
    expect(opts.duration).toBe(Infinity);
    type("1234");
    await act(async () => {
      opts.action.onClick();
      await vi.advanceTimersByTimeAsync(100);
    });
    await vi.waitFor(() => expect(assign).toHaveBeenCalled());
    expect(calls).toContain("DELETE /api/v1/auth/sessions/31");
    expect(calls).not.toContain("DELETE /api/v1/auth/sessions/32");
    expect(assign).toHaveBeenCalledWith(`/login?next=${encodeURIComponent("/profile?tab=x")}&reason=expired`);
    expect(unsentOf("7")?.fields).toMatchObject([{ value: "1234" }]);
  });

  it("no warning when another tab has signed in again meanwhile", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    left = 6 * 60;
    view();
    await act(async () => vi.advanceTimersByTimeAsync(100));
    left = 8 * 3600;
    await act(async () => vi.advanceTimersByTimeAsync(3 * MIN));
    expect(toast.warning).not.toHaveBeenCalled();
  });
});

describe("the end", () => {
  it("a 401 keeps the text, signs out and goes to the sign-in page once, with the way back", async () => {
    view();
    await known();
    type("1234");
    alive = false;
    await act(async () => {
      await Promise.all([request("/a", { silent: true }).catch(() => 0), request("/b", { silent: true }).catch(() => 0)]);
    });
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    expect(assign).toHaveBeenCalledWith(`/login?next=${encodeURIComponent("/profile?tab=x")}&reason=expired`);
    expect(calls).toContain("POST /api/auth/logout");
    expect(unsentOf("7")?.fields).toMatchObject([{ label: "Dahili", value: "1234" }]);
  });

  it("a 401 of a token that was just replaced does not sign anyone out", async () => {
    view();
    await known();
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (u: string, i?: RequestInit) => (u.endsWith("/late") ? new Response("{}", { status: 401 }) : real(u, i))));
    await act(async () => void (await request("/late", { silent: true }).catch(() => 0)));
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    expect(assign).not.toHaveBeenCalled();
  });
});

it("a page whose person is not known yet keeps nothing, least of all under the last one's name", async () => {
  const first = view();
  await known();
  first.unmount();
  alive = false;
  view();
  type("1234");
  await waitFor(() => expect(assign).toHaveBeenCalled());
  expect(sessionStorage).toHaveLength(0);
});

describe("after signing in again", () => {
  const end = async () => {
    const v = view();
    await known();
    type("1234");
    alive = false;
    await act(async () => void (await request("/a", { silent: true }).catch(() => 0)));
    await waitFor(() => expect(assign).toHaveBeenCalled());
    v.unmount();
    alive = true;
  };

  it("the text is back in its field and in the page's state, and nothing stays stored", async () => {
    await end();
    view();
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent("1234"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Oturum bitmeden yazdıklarınız yerine kondu. Kaydetmeyi unutmayın."));
    expect(screen.queryByTestId("unsent-text")).toBeNull();
    expect(sessionStorage).toHaveLength(0);
  });

  it("another person sees nothing of it", async () => {
    await end();
    user = 8;
    view();
    await waitFor(() => expect(sessionStorage).toHaveLength(0));
    expect(screen.getByTestId("state")).toHaveTextContent(/^12$/);
    expect(screen.queryByTestId("unsent-text")).toBeNull();
  });

  it("R15 NAI-002: the note of a sheet that is closed now is listed with its slot and says how it comes back", async () => {
    sessionStorage.setItem("smartsched.unsentText", JSON.stringify({ user: "7", path: "/bookings", at: Date.now(), fields: [{ key: "k", label: "Notlar · A 107 · 04.03.2027 · P5", value: "Seminer notu", was: "", keep: "book|x" }] }));
    view();
    const box = await screen.findByTestId("unsent-text");
    expect(box).toHaveTextContent("Notlar · A 107 · 04.03.2027 · P5");
    expect(box).toHaveTextContent("yeniden açtığınızda yazınız yerine gelir");
    // the request was sent from the sheet: nothing is left to list
    act(() => dropKept("book|x"));
    // on a busy host the list may still be about to subscribe to the store: it reads it once more when it does
    await waitFor(() => expect(screen.queryByTestId("unsent-text")).toBeNull());
  });

  it("on another page it is listed for copying; closing deletes it and keeps the focus on the page", async () => {
    await end();
    window.location.pathname = "/reserve";
    view(false);
    const box = await screen.findByTestId("unsent-text");
    expect(box).toHaveTextContent("Dahili");
    expect(box).toHaveTextContent("1234");
    fireEvent.click(screen.getByTestId("unsent-close"));
    expect(screen.queryByTestId("unsent-text")).toBeNull();
    expect(sessionStorage).toHaveLength(0);
    expect(document.getElementById("main")).toHaveFocus();
  });
});
