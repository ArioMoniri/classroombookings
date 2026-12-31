/** Flow loop round 17: refused names at their field (ADM-001), the phone room row (ADM-005), the users table (ACA-003). */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { HttpError } from "@/lib/api/client";
import { crbsAdmin } from "@/lib/api/crbs";
import { I18nProvider } from "@/lib/i18n/provider";
import { CreateTermDialog } from "@/components/common/term-create";
import { IdentityStatusCell } from "./users-admin-identity";
import { useFieldRefusals } from "./field-refusals";

const refusal = (field: string, tr: string, en: string) =>
  new HttpError(422, "422", { detail: [{ loc: ["body", field], type: "value_error", msg: `Value error, ${en}`, ctx: { code: "code_characters", message_tr: tr, message_en: en } }] });
const wrap = (locale: "tr" | "en") =>
  function W({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={new QueryClient()}><I18nProvider initialLocale={locale}>{children}</I18nProvider></QueryClientProvider>;
  };

describe("a refused name is said at its field", () => {
  it("in the reader's language, with the focus on it, until the person types", () => {
    document.body.insertAdjacentHTML("beforeend", '<input id="rm-code-x" />');
    const { result } = renderHook(() => useFieldRefusals({ code: "rm-code-x" }), { wrapper: wrap("tr") });
    let taken = false;
    act(() => void (taken = result.current.take(refusal("code", "Kodda < kullanılamaz.", "A code cannot contain <."))));
    expect(taken).toBe(true);
    expect(result.current.at.code).toBe("Kodda < kullanılamaz.");
    expect(result.current.input("code")).toEqual({ id: "rm-code-x", "aria-invalid": true, "aria-describedby": "rm-code-x-error" });
    expect(document.getElementById("rm-code-x")).toHaveFocus();
    act(() => result.current.clear());
    expect(result.current.at.code).toBeUndefined();
    act(() => void (taken = result.current.take(refusal("capacity", "x", "y"))));
    expect(taken).toBe(false); // not a field of this form: the form's own line says it
    act(() => void (taken = result.current.take(new HttpError(409, "exists"))));
    expect(taken).toBe(false);
  });

  it("the term form shows it under the code", async () => {
    vi.spyOn(crbsAdmin.terms, "create").mockRejectedValue(refusal("code", "Dönem kodunda < kullanılamaz.", "x"));
    render(<CreateTermDialog open onOpenChange={vi.fn()} onCreated={vi.fn()} />, { wrapper: wrap("tr") });
    fireEvent.change(screen.getByTestId("term-create-code"), { target: { value: "<b>" } });
    const [start, end] = [screen.getByTestId("term-create-start"), screen.getByTestId("term-create-end")];
    for (const [el, v] of [[start, "01.09.2031"], [end, "31.01.2032"]] as const) {
      fireEvent.change(el, { target: { value: v } });
      fireEvent.blur(el);
    }
    fireEvent.click(screen.getByTestId("term-create-save"));
    expect(await screen.findByText("Dönem kodunda < kullanılamaz.")).toHaveAttribute("role", "alert");
    expect(screen.getByTestId("term-create-code")).toHaveAttribute("aria-invalid", "true");
  });
});

describe("lists that were cut", () => {
  it("the invitation's state breaks into lines instead of running under the actions column", () => {
    render(<IdentityStatusCell view={{ word: "invited", tone: "pending", daysLeft: 30, expiredAt: null }} inviterName="Y. K." />, { wrapper: wrap("tr") });
    const cell = screen.getByTestId("identity-status");
    expect(cell).toHaveClass("whitespace-normal");
    expect(cell.querySelector(".truncate")).toBeNull();
    expect(cell).toHaveTextContent("30 gün kaldı · Y. K.");
  });

  it("no text column of the users table keeps its text on one line", () => {
    const s = readFileSync("src/components/admin/users-admin.tsx", "utf8");
    const cells = [...s.slice(s.indexOf('data-testid="users-table"'), s.indexOf('<TableCell pin="end"')).matchAll(/<TableCell className="([^"]*)"/g)].map((m) => m[1]);
    expect(cells.length).toBe(7);
    expect(cells.filter((c) => !c!.includes("whitespace-normal"))).toEqual([]);
  });
});
