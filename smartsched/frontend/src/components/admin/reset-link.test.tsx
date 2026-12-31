/**
 * #444: the button of the forgotten-password mail opens the form with the code filled in. The code stands after the `#`
 * (no server, access log or referrer sees it) and leaves the address at once; the error reporter never sends it.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scrubClient } from "@/lib/api/ops";
import { I18nProvider } from "@/lib/i18n/provider";
import { linkCode, withoutLinkCode } from "@/lib/reset-link";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }) }));
import { ResetPassword } from "./reset-password";

const CODE = ["sample", "code_of", "a-test"].join("-");
const open = (address: string) => window.history.replaceState(null, "", address);
const page = () => (
  <QueryClientProvider client={new QueryClient()}>
    <I18nProvider initialLocale="tr">
      <ResetPassword />
    </I18nProvider>
  </QueryClientProvider>
);
const field = () => document.getElementById("rs-token") as HTMLInputElement | null;

beforeEach(() => vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 400 }))));
afterEach(() => {
  vi.unstubAllGlobals();
  open("/");
});

describe("the link of the reset mail", () => {
  it.each([`/reset-password#token=${CODE}`, `/reset-password?token=${CODE}`])("opens the form with the code and leaves a clean address", async (address) => {
    open(address);
    render(page());
    expect(field()).toHaveValue(CODE);
    await waitFor(() => expect(window.location.href).not.toContain(CODE));
    expect(window.location.pathname).toBe("/reset-password");
    // nothing is spent or sent by opening it
    expect(JSON.stringify(vi.mocked(fetch).mock.calls)).not.toMatch(/auth|sample-code/);
    fireEvent.change(screen.getByTestId("set-password-input"), { target: { value: "uzun bir cümle olsun" } });
    await act(async () => fireEvent.submit(screen.getByTestId("set-password-form")));
    expect(JSON.stringify(vi.mocked(fetch).mock.calls)).toContain(CODE);
  });

  it("works in a tab that shows the page already", async () => {
    open("/reset-password");
    render(page());
    expect(field()).toBeNull();
    open(`/reset-password#token=${CODE}`);
    act(() => void window.dispatchEvent(new HashChangeEvent("hashchange")));
    expect(field()).toHaveValue(CODE);
    await waitFor(() => expect(window.location.hash).toBe(""));
  });

  it("the page of the server asks for the address: it never saw a code", () => {
    open(`/reset-password#token=${CODE}`);
    expect(renderToString(page())).not.toContain(CODE);
  });

  it("keeps the field a person already types in when the page becomes ready", async () => {
    // building the form anew at that moment emptied the address and left "Kod gönder" switched off (e2e T-R2-06)
    open("/reset-password");
    const box = document.createElement("div");
    document.body.append(box);
    box.innerHTML = renderToString(page());
    const before = box.querySelector("input");
    expect(before).not.toBeNull();
    const ui = render(page(), { container: box, hydrate: true });
    await act(async () => {});
    expect(box.querySelector("input")).toBe(before);
    ui.unmount();
    box.remove();
  });
});

describe("the code in an address", () => {
  it("is read and removed; the rest stays", () => {
    const at = { pathname: "/reset-password", search: "?lang=en&token=a", hash: "#top" };
    expect(linkCode(at)).toBe("a");
    expect(withoutLinkCode(at)).toBe("/reset-password?lang=en#top");
    expect(withoutLinkCode({ pathname: "/reset-password", search: "", hash: "#token=a" })).toBe("/reset-password");
    expect(linkCode({ search: "", hash: "", pathname: "/" })).toBe("");
  });
  it("is not in an error report", () => {
    expect(scrubClient(`https://x.tr/reset-password#token=${CODE}`)).toBe("https://x.tr/reset-password#token=[token]");
  });
});
