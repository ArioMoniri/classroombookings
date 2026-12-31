// Flow-loop round 12: the reset page tells a typed code from the e-mailed link and a wrong code from a spent one (#302),
// and the focus moves with the steps (#305).
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";

const nav = vi.hoisted(() => ({ router: { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => nav.router }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));
import { ResetPassword } from "./reset-password";

let answer: () => Response | Promise<Response>;
const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
beforeEach(() => {
  window.history.replaceState(null, "", "/reset-password");
  answer = () => res(202, { detail: "ok" });
  vi.stubGlobal("fetch", vi.fn(async () => answer()));
});
afterEach(() => vi.unstubAllGlobals());

const view = (locale: "tr" | "en" = "tr") =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale={locale}>
        <ResetPassword />
      </I18nProvider>
    </QueryClientProvider>,
  );
const code = () => document.getElementById("rs-token") as HTMLInputElement;
const send = async (typed?: string) => {
  if (typed) fireEvent.change(code(), { target: { value: typed } });
  fireEvent.change(screen.getByTestId("set-password-input"), { target: { value: "uzun bir cümle olsun" } });
  await act(async () => fireEvent.submit(screen.getByTestId("set-password-form")));
};

describe("#302: a refused code", () => {
  it("typed wrong: says the code is wrong, and the code field has the focus", async () => {
    view();
    fireEvent.click(screen.getByRole("button", { name: "Kodum var" }));
    answer = () => res(400, { detail: { code: "invalid_code" } });
    await send("YANLIS-KOD-1");
    const alert = await screen.findByTestId("set-password-refused");
    expect(alert).toHaveTextContent("Kod hatalı.");
    expect(alert).not.toHaveTextContent(/bağlantı|süresi/);
    expect(code()).toHaveFocus();
    expect(code()).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(code(), { target: { value: "x" } });
    expect(code()).not.toHaveAttribute("aria-invalid");
  });

  it("typed but spent: says it has expired or was used", async () => {
    view("en");
    fireEvent.click(screen.getByRole("button", { name: "I have a code" }));
    answer = () => res(400, { detail: { code: "code_expired" } });
    await send("OLD-CODE-1234");
    expect(await screen.findByTestId("set-password-refused")).toHaveTextContent("This code has expired or was already used. Ask for a new one.");
  });

  it("the link of the e-mail keeps the link's text; the same link with a changed code is a typed code", async () => {
    window.history.replaceState(null, "", "/reset-password#token=abcdefgh1234");
    view();
    answer = () => res(400, { detail: { code: "code_expired" } });
    await send();
    expect(await screen.findByTestId("set-password-expired")).toHaveTextContent("Bu bağlantının süresi dolmuş");
    answer = () => res(400, { detail: { code: "invalid_code" } });
    await send("abcdefgh1235");
    expect(await screen.findByTestId("set-password-refused")).toHaveTextContent("Kod hatalı.");
  });

  it.each([
    ["too many tries", () => res(429, { detail: { code: "rate_limited", retry_after: 130 } }), "Çok fazla deneme yapıldı. 3 dakika sonra yeniden deneyin."],
    ["no connection", () => Promise.reject(new TypeError("offline")), "Sunucuya ulaşılamıyor."],
    ["a server error", () => res(503, {}), "Sunucu"],
  ])("%s is not called an expired link", async (_n, a, text) => {
    window.history.replaceState(null, "", "/reset-password#token=abcdefgh1234");
    view();
    answer = a;
    await send();
    const alert = await screen.findByTestId("set-password-refused");
    expect(alert).toHaveTextContent(text);
    expect(alert).not.toHaveTextContent("bağlantının süresi");
  });
});

describe("#305: the focus moves with the steps", () => {
  it("the first open leaves the page as it is; the answer, the code and the e-mail field take it in turn", async () => {
    view();
    expect(document.body).toHaveFocus();
    fireEvent.change(document.getElementById("rs-email")!, { target: { value: "a@uni.edu.tr" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Kod gönder" })));
    await waitFor(() => expect(screen.getByTestId("reset-answer")).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Kodum var" }));
    expect(code()).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Kod istiyorum" }));
    expect(document.getElementById("rs-email")).toHaveFocus();
  });
});
