/**
 * Catalogue edit sheet of a course (R05-ADM-8): #121 the delete row is there for a course that sections use and
 * says why; #122 "Kaydedildi · {name}" is announced the moment the save answers, not after the list re-read.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { I18nProvider } from "@/lib/i18n/provider";
import { CatalogAdmin } from "./catalog-admin";

vi.mock("sonner", async (orig) => ({ ...(await orig<typeof import("sonner")>()), toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), warning: vi.fn() }) }));

const COURSE = { id: 1295, code: "PSY277", display_code: "PSY 277", name: "Statistical Applications in Psychology I", t_hours: 3, u_hours: 2, l_hours: 0, credits: null, ects: 5 };
// the usage answer of the round-5 stack for PSY 277 (one section, delete refused with 409)
const USAGE = { entity: "course", id: 1295, uses: { sections: 1 }, blocked: true, action: "delete", last_change: null };

let calls: { method: string; url: string }[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function mockApi(opts: { slowList?: number } = {}) {
  calls = [];
  let saved = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const u = String(url);
      const method = init?.method ?? "GET";
      calls.push({ method, url: u });
      const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
      if (u.includes("/auth/me")) return json({ id: 1, username: "admin", role: "ADMIN", permissions: ["planning.view", "planning.edit"], department_id: null });
      if (u.includes("/catalog/usage/course/1295")) return json(USAGE);
      if (u.match(/\/courses\/1295$/) && method === "PUT") {
        saved = true;
        return json({ ...COURSE, name: "Statistical Applications in Psychology I (EN)" });
      }
      if (u.match(/\/courses\/1295$/) && method === "DELETE") return json({ detail: { message: "used by 1 section(s)", sections: 1 } }, 409);
      if (u.includes("/courses")) {
        // the list re-read after a save is slow on a 1 676-row catalogue
        if (saved && opts.slowList) await sleep(opts.slowList);
        return json({ items: [COURSE], total: 1, limit: 100, offset: 0 });
      }
      return json({});
    }),
  );
}

function renderIt() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider initialLocale="tr">
        <CatalogAdmin tab="courses" />
      </I18nProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(toast.success).mockClear();
});

describe("course sheet: delete of a course with sections (#121)", () => {
  it("shows the delete row with the reason, and the blocked dialog lists '1 şube' without a DELETE request", async () => {
    mockApi();
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "PSY 277 Statistical Applications in Psychology I kaydını düzenle" }));
    const sheet = await screen.findByTestId("catalog-sheet");
    const del = await within(sheet).findByTestId("catalog-delete");
    await waitFor(() => expect(del).not.toBeDisabled());
    // the reason is readable before pressing anything
    expect(within(sheet).getByTestId("catalog-delete-hint")).toHaveTextContent("1 şube");
    fireEvent.click(del);
    const dlg = await screen.findByTestId("catalog-delete-dialog");
    expect(within(dlg).getByText("PSY 277 Statistical Applications in Psychology I silinemez")).toBeInTheDocument();
    expect(within(dlg).getByTestId("catalog-delete-uses")).toHaveTextContent("1 şube");
    expect(within(dlg).queryByTestId("catalog-delete-confirm")).toBeNull();
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
  });
});

describe("course sheet: save announces 'Kaydedildi' (#122)", () => {
  it("toasts as soon as the save answers, before the slow list re-read, then closes the sheet", async () => {
    mockApi({ slowList: 600 });
    renderIt();
    fireEvent.click(await screen.findByRole("button", { name: "PSY 277 Statistical Applications in Psychology I kaydını düzenle" }));
    const sheet = await screen.findByTestId("catalog-sheet");
    fireEvent.change(within(sheet).getByTestId("catalog-field-name"), { target: { value: "Statistical Applications in Psychology I (EN)" } });
    fireEvent.click(within(sheet).getByTestId("catalog-save"));
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Kaydedildi · PSY 277"), { timeout: 300 });
    // the sheet closes once the list is fresh (focus goes back to the row)
    await waitFor(() => expect(screen.queryByTestId("catalog-sheet")).toBeNull(), { timeout: 2000 });
  });
});
