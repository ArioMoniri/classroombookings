/** #359: two departments that are one department written twice become one, from the notice and from a row's menu. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fieldLabel } from "@/components/audit/audit-model";
import { auditSentence } from "@/components/audit/audit-view";
import { I18nProvider } from "@/lib/i18n/provider";
import { translate, type Locale, type MessageKey } from "@/lib/i18n";

const phone = vi.hoisted(() => ({ value: false }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/departments", useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/bookings/use-is-phone", () => ({ useIsPhone: () => phone.value, useIsCompact: () => phone.value }));

import { DepartmentsAdmin } from "./departments-admin";

const A = { id: 1, name: "Deneme Teknikleri (İ.Ö.)", classes: 12, faculty: "Deneme Fakültesi" };
const B = { id: 2, name: "Deneme Teknikleri İ.Ö.", classes: 3, faculty: null };
const C = { id: 3, name: "Deneme Bakımı İ.Ö.", classes: 40, faculty: null };
const COUNTS = { classes: 3, people: 1, rules: 2 };
const both = { channels: 1 };

type Req = { method: string; url: string; body: unknown };
let calls: Req[] = [];
let answers: Record<string, () => [number, unknown]> = {};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  phone.value = false;
  calls = [];
  const names = new Map([A, B, C].map((d) => [d.id, d]));
  answers = { doubles: () => [200, [{ keep: A, other: B }]] };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : null;
      const url = req?.url ?? String(input);
      const method = init?.method ?? req?.method ?? "GET";
      calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : null });
      if (url.includes("/departments/doubles")) return json(...answers.doubles!());
      if (url.includes("/merge-options")) return json(200, { department: B, options: [{ ...A, same_name: true }, { ...C, same_name: false }] });
      const at = /departments\/(\d+)\/merge-preview\?other_id=(\d+)/.exec(url);
      if (at) return json(200, { keep: names.get(Number(at[1])), other: names.get(Number(at[2])), counts: Number(at[1]) === 1 ? COUNTS : { classes: 12, novelty: 4 }, both });
      if (url.endsWith("/merge")) return json(...answers.merge!());
      if (url.includes("/departments")) return json(200, [A, B, C].map(({ id, name }) => ({ id, name, user_count: 0 })));
      return json(200, []);
    }),
  );
});

const show = (locale: Locale = "tr") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale={locale}>
        <DepartmentsAdmin />
      </I18nProvider>
    </QueryClientProvider>,
  );
const posts = () => calls.filter((c) => c.method === "POST");

describe("departments written twice (#359)", () => {
  it("says nothing when there is no pair", async () => {
    answers.doubles = () => [200, []];
    show();
    await screen.findByTestId("departments-table");
    await waitFor(() => expect(calls.some((c) => c.url.includes("doubles"))).toBe(true));
    expect(screen.queryByTestId("department-doubles")).toBeNull();
  });

  it("shows the first pairs, and all of them on request", async () => {
    answers.doubles = () => [200, [1, 2, 3, 4, 5].map((i) => ({ keep: { ...A, id: i * 10 }, other: { ...B, id: i * 10 + 1 } }))];
    show();
    const notice = await screen.findByTestId("department-doubles");
    expect(notice).toHaveTextContent("5 bölüm iki kez yazılmış olabilir");
    expect(within(notice).getAllByRole("listitem")).toHaveLength(3);
    fireEvent.click(within(notice).getByTestId("department-doubles-all"));
    expect(within(notice).getAllByRole("listitem")).toHaveLength(5);
  });

  it("keeps the one with more classes, says what moves in words, and sends the confirmed counts", async () => {
    answers.merge = () => [200, { id: 1, name: A.name, merged: B.name, counts: COUNTS }];
    show();
    fireEvent.click(await screen.findByRole("button", { name: `${A.name} ile ${B.name} bölümlerini karşılaştır` }));
    const sheet = await screen.findByTestId("department-merge");
    expect(within(sheet).getByTestId("department-merge-keep-1")).toBeChecked();
    const moves = await within(sheet).findByTestId("department-merge-preview");
    expect(within(moves).getAllByRole("listitem").map((x) => x.textContent)).toEqual(["3 ders", "1 kullanıcı", "2 planlama kuralı"]);
    expect(moves).toHaveTextContent("bildirim kanalı");
    expect(moves).toHaveTextContent("Birleştirme geri alınamaz.");
    fireEvent.click(within(sheet).getByTestId("department-merge-confirm"));
    await waitFor(() => expect(screen.queryByTestId("department-merge")).toBeNull());
    expect(posts()).toHaveLength(1);
    expect(posts()[0]!.url).toMatch(/\/departments\/1\/merge$/);
    expect(posts()[0]!.body).toEqual({ other_id: 2, expected: COUNTS });
  });

  it("counts again when the other name is to stay; a kind without a word is another record", async () => {
    show();
    fireEvent.click(await screen.findByTestId("department-double-2"));
    fireEvent.click(await screen.findByTestId("department-merge-keep-2"));
    await waitFor(() => expect(screen.getByTestId("department-merge-preview")).toHaveTextContent("12 ders"));
    expect(screen.getByTestId("department-merge-preview")).toHaveTextContent("4 başka kayıt");
    expect(screen.getByTestId("department-merge")).not.toHaveTextContent("novelty");
  });

  it("shows the new numbers when they changed, and sends those next", async () => {
    const fresh = { ...COUNTS, classes: 5 };
    answers.merge = () => [409, { detail: { code: "counts_changed", message: "changed", message_tr: "değişti", preview: { keep: A, other: B, counts: fresh, both: {} } } }];
    show();
    fireEvent.click(await screen.findByTestId("department-double-2"));
    await screen.findByTestId("department-merge-preview");
    fireEvent.click(screen.getByTestId("department-merge-confirm"));
    expect(await screen.findByTestId("department-merge-error")).toHaveTextContent("Yeni sayılara bakıp yeniden onaylayın.");
    expect(screen.getByTestId("department-merge-preview")).toHaveTextContent("5 ders");
    fireEvent.click(screen.getByTestId("department-merge-confirm"));
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(posts()[1]!.body).toEqual({ other_id: 2, expected: fresh });
  });

  it("gives the server's own sentence when it refuses", async () => {
    answers.merge = () => [409, { detail: { code: "import_running", message: "An import is running.", message_tr: "Bir içe aktarma sürüyor." } }];
    show();
    fireEvent.click(await screen.findByTestId("department-double-2"));
    await screen.findByTestId("department-merge-preview");
    fireEvent.click(screen.getByTestId("department-merge-confirm"));
    expect(await screen.findByTestId("department-merge-error")).toHaveTextContent("Bir içe aktarma sürüyor.");
  });

  it.each([false, true])("opens from a row's menu and asks for the other one first (phone: %s)", async (isPhone) => {
    phone.value = isPhone;
    show();
    const menu = await screen.findByRole("button", { name: `${B.name} için işlemler` });
    expect(menu).toHaveClass("pointer-coarse:size-11");
    fireEvent.click(menu);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Başka bir bölümle birleştir…" }));
    const select = await screen.findByLabelText(`${B.name} hangi bölümle birleşsin?`);
    expect(screen.getByTestId("department-merge-confirm")).toBeDisabled();
    expect([...select.querySelectorAll("optgroup")].map((g) => [g.label, g.textContent])).toEqual([
      ["Adı aynı görünenler", A.name],
      ["Diğer bölümler", C.name],
    ]);
    fireEvent.change(select, { target: { value: "1" } });
    expect(await screen.findByTestId("department-merge-keep-1")).toBeChecked();
    await screen.findByTestId("department-merge-preview");
    expect(screen.getByTestId("department-merge-confirm")).toBeEnabled();
  });

  it("reads in English too", async () => {
    show("en");
    expect(await screen.findByTestId("department-doubles")).toHaveTextContent("1 department may be written twice");
    fireEvent.click(screen.getByTestId("department-double-2"));
    expect(await screen.findByTestId("department-merge-preview")).toHaveTextContent("1 user");
    expect(screen.getByTestId("department-merge")).toHaveTextContent("A merge cannot be undone.");
  });

  it("is a sentence with named fields in the audit log", () => {
    const t = (key: MessageKey, vars?: Record<string, string | number>) => translate("tr", key, vars);
    expect(auditSentence("department.merge", "department", t)).toBe("Bölümler birleştirildi");
    expect(fieldLabel("merged_name", t)).toBe("Birleştirilen bölüm");
    expect(fieldLabel("moved_classes", t)).toBe("Taşınan ders");
  });
});
