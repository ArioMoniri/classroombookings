/** FLT R4 #95: the rows panel mounts for every job with rows (not only AI-read pending ones), filters by state with
 * the API's counts, shows provenance and rejects a row before the commit. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { defaultRowFilter, RowsPanel } from "./rows-panel";

const row = (i: number, course: string) => ({
  id: `r:0:${i}`,
  file_index: 0,
  record_index: i,
  entity: "meeting",
  method: "direct",
  review_required: false,
  state: "ready",
  confidence: 1,
  low_confidence: false,
  values: { course, section: "1", room: "A 206" },
  issues: [],
  provenance: { file: "v5.xlsx", sheet: "Sayfa1", row: 540 + i },
});
const ROWS = [row(1, "PHAR 240"), row(2, "PHAR 241"), row(3, "MED 101")];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("RowsPanel (FLT R4 #95)", () => {
  const calls: { method: string; url: URL; body?: unknown }[] = [];
  beforeEach(() => {
    calls.length = 0;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input instanceof Request ? input.url : input), "http://localhost");
      const method = init?.method ?? "GET";
      calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (method === "POST" && url.pathname === "/api/v1/council/jobs/7/rows/decisions") return json({ decided: 1 });
      if (url.pathname === "/api/v1/council/jobs/7/rows") {
        const state = url.searchParams.get("state");
        const q = url.searchParams.get("q")?.toLocaleLowerCase("tr");
        const sel = ROWS.filter((r) => (!state || r.state === state) && (!q || r.values.course.toLocaleLowerCase("tr").includes(q)));
        const limit = Number(url.searchParams.get("limit") ?? 100);
        return json({ total: sel.length, offset: 0, limit, items: sel.slice(0, limit), counts: { state: { ready: 3 }, method: { direct: 3 }, total: 3 }, bulk_max: 50 });
      }
      return json({ detail: `unexpected ${method} ${url.pathname}` }, 501);
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  function mount(onChanged = vi.fn()) {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider initialLocale="tr">
          <RowsPanel jobId={7} onChanged={onChanged} />
        </I18nProvider>
      </QueryClientProvider>,
    );
    return onChanged;
  }

  it("shows one file's rows when its counts were pressed, and goes back to all (L581)", async () => {
    const all = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider initialLocale="tr">
          <RowsPanel jobId={7} file={{ index: 4, filename: "guz.xlsx" }} onAllFiles={all} onChanged={vi.fn()} />
        </I18nProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByTestId("rows-file")).toHaveTextContent("guz.xlsx");
    await screen.findAllByTestId("council-row");
    expect(calls.filter((c) => c.url.searchParams.get("limit") === "50").every((c) => c.url.searchParams.get("file") === "4")).toBe(true);
    await userEvent.setup().click(screen.getByRole("button", { name: "Bütün dosyalar" }));
    expect(all).toHaveBeenCalled();
  });

  it("opens on every row when nothing is pending", () => {
    expect(defaultRowFilter({ state: { ready: 3104 } })).toBe("all");
    expect(defaultRowFilter({ state: { ready: 3000, pending: 36 } })).toBe("pending");
    expect(defaultRowFilter(undefined)).toBe("all");
  });

  it("renders direct/ready rows with the state counts and provenance; Reddet posts a reject decision", async () => {
    const onChanged = mount();
    const panel = await screen.findByTestId("onboarding-rows");
    expect(within(panel).getByTestId("rows-total")).toHaveTextContent("3 satır");
    expect(within(panel).getByTestId("rows-filter-ready")).toHaveTextContent("Hazır");
    expect(within(panel).getByTestId("rows-filter-ready")).toHaveTextContent("3");
    expect(within(panel).getByTestId("rows-filter-all")).toHaveAttribute("aria-pressed", "true");
    const rows = await within(panel).findAllByTestId("council-row");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("PHAR 240 · 1 · A 206");
    expect(within(rows[0]).getByTestId("row-provenance")).toHaveTextContent("v5.xlsx · Sayfa1 · R541");
    expect(within(panel).queryByTestId("rows-accept-selected")).toBeNull(); // bulk approval is for pending AI rows only
    const reject = within(rows[0]).getByTestId("row-reject");
    expect(reject.className).toContain("pointer-coarse:size-11");
    await userEvent.setup().click(reject);
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    const post = calls.find((c) => c.method === "POST");
    expect(post?.body).toEqual({ decisions: [{ row_id: "r:0:1", action: "reject" }], confirm: false });
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("filters by state and searches by course code through the API", async () => {
    mount();
    const panel = await screen.findByTestId("onboarding-rows");
    await within(panel).findAllByTestId("council-row");
    const user = userEvent.setup();
    await user.click(within(panel).getByTestId("rows-filter-rejected"));
    await screen.findByTestId("rows-empty");
    expect(calls.some((c) => c.url.searchParams.get("state") === "rejected")).toBe(true);
    await user.click(within(panel).getByTestId("rows-filter-all"));
    await user.type(within(panel).getByTestId("rows-search"), "phar{Enter}");
    await waitFor(() => expect(within(panel).getAllByTestId("council-row")).toHaveLength(2));
    expect(calls.some((c) => c.url.searchParams.get("q") === "phar")).toBe(true);
  });

  it("names a calendar row by its event and its days (LAST-C-01)", async () => {
    const day = (i: number, label: string | null, start_date: string, end_date = start_date) => ({ ...row(i, ""), entity: "calendar", values: { type: "calendar", kind: "HOLIDAY", label, start_date, end_date } });
    const items = [day(1, "Bahar Bayramı", "2027-01-13"), day(2, "Ara tatil", "2027-01-20", "2027-01-21"), { ...day(3, null, ""), values: { type: "calendar" } }];
    vi.stubGlobal("fetch", async () => json({ total: 3, offset: 0, limit: 50, items, counts: { state: { ready: 3 }, method: { direct: 3 }, total: 3 }, bulk_max: 50 }));
    mount();
    const rows = await screen.findAllByTestId("council-row");
    expect(rows[0]).toHaveTextContent("Bahar Bayramı · 13 Oca 2027");
    expect(rows[1]).toHaveTextContent("Ara tatil · 20 Oca 2027 - 21 Oca 2027");
    expect(rows[2]).toHaveTextContent("takvim satırı");
    expect(rows[2]).not.toHaveTextContent("calendar");
  });
});
